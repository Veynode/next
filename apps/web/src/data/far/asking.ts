import { ASK, ask, type Asking, createNonce, GIVE_UP, type Stream } from "@veynode/link"
import { RelayEnd } from "@veynode/protocol"
import { atom, getDefaultStore } from "jotai"

import { call } from "./call"
import { kept } from "./kept"

export type FarComputer = { id: string; name: string }

export type FarAsking = {
  computer: FarComputer
  /** Six digits, once both have it. */
  number?: string
  /** The person said here that the computer shows the same. */
  isSame: boolean
  /** The computer said yes. Both that and `isSame` are needed: then the asking is over and the computer is kept. */
  isAllowed: boolean
  /** Why it ended without that. `off`: it could not be reached. */
  ended?: "refused" | "busy" | "gone" | "off"
}

/** The computer forgets it then, too. */
const LIVES_MS = 5 * 60_000
const RETRY_MS = 1000
/** That the person gave up is on its way for so long. */
const PARTING_MS = 1000

const state = atom<FarAsking>()
/** The computer that this browser asks to be let in, if there is one. */
export const farAsking = atom((get) => get(state))

const show = (asking: FarAsking | undefined) => getDefaultStore().set(state, asking)
/** Ends the asking there is, and says so to the computer, whose question would stay. */
let giveUp = () => {}

/** A computer that is not the right one could say yes by itself. Only the person can tell, by the number. */
function change(news: Partial<FarAsking>): void {
  const before = getDefaultStore().get(state)
  if (!before) return
  const asking = { ...before, ...news }
  const isIn = asking.isSame && asking.isAllowed
  if (isIn) kept.add(asking.computer)
  show(isIn ? undefined : asking)
}

/** In place of the asking there is. */
export function askComputer(computer: FarComputer): void {
  giveUp()
  show({ computer, isSame: false, isAllowed: false })
  const asking: Asking = { nonce: createNonce() }
  let isOver = false
  let hangUp = () => {}
  let stream: Stream | undefined
  let again: ReturnType<typeof setTimeout> | undefined
  const stop = () => {
    isOver = true
    clearTimeout(late)
    clearTimeout(again)
  }
  const end = (news: Partial<FarAsking>) => {
    if (isOver) return
    stop()
    hangUp()
    change(news)
  }
  const late = setTimeout(end, LIVES_MS, { ended: "gone" })
  giveUp = () => {
    if (isOver) return
    stop()
    stream?.send(GIVE_UP)
    setTimeout(hangUp, stream ? PARTING_MS : 0)
  }
  const dial = () => {
    hangUp = call(computer.id, {
      ready: async (connection) => {
        stream = connection.open(ASK)
        stream.onClose = hangUp
        const { publicKey: browser } = await kept.identity()
        await ask(
          stream,
          { browser, computer: computer.id, asking },
          {
            number: (number) => isOver || change({ number }),
            said: (said) => end(said === "allowed" ? { isAllowed: true } : { ended: said }),
          },
        )
      },
      closed: (code) => {
        if (isOver) return
        // A phone that was locked goes on where it was, with the number that the computer shows.
        if (asking.theirs !== undefined && code !== RelayEnd.signedOut) again = setTimeout(dial, RETRY_MS)
        else end({ ended: code === RelayEnd.busy ? "busy" : "off" })
      },
    })
  }
  dial()
}

export const confirmSame = (): void => change({ isSame: true })

export function cancelAsking(): void {
  giveUp()
  show(undefined)
}
