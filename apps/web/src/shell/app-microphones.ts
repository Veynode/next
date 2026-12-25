import { serverOfKey } from "@veynode/protocol"
import { useStore } from "jotai"
import { useEffect } from "react"

import { nodes, useNodes } from "../data/node"
import { type Place, placeKey } from "../data/nodes"
import type { AppNavigator } from "../navigation"
import { savedAtom } from "./use-saved"

type Answers = Record<string, boolean>

/** Whether the Apps of an MCP server may use this device's microphone. One that is not in it never asked for that. */
export const appMicrophonesAtom = savedAtom("app-microphones", readAnswers, true)

function readAnswers(saved: unknown): Answers {
  const entries = saved !== null && typeof saved === "object" ? Object.entries(saved) : []
  return Object.fromEntries(entries.filter((one): one is [string, boolean] => typeof one[1] === "boolean"))
}

/** Two computers may each have a server of this name. */
export const microphoneKey = (place: Place, server: string) => `${placeKey(place)} ${server}`
export const serverOf = (key: string) => key.slice(key.indexOf(" ") + 1)

/** Asks the person once for each server, when an App of it is in front of them and wants to listen. */
export function useAppMicrophones(navigator: AppNavigator) {
  const store = useStore()
  const { places } = useNodes()
  useEffect(() => {
    for (const place of places) {
      const { apps } = place.node
      // Wherever its chat is: the person answers for the server, and takes it back where that is in Settings.
      const keyOf = (server: string) => {
        const { name, of } = serverOfKey(server)
        const its = of === undefined ? place : nodes.at(of)
        return its ? microphoneKey(its, name) : `${of} ${name}`
      }
      apps.mayListen = (server) => store.get(appMicrophonesAtom)[keyOf(server)]
      apps.onAskToListen = (server) => {
        const key = keyOf(server)
        // However the dialog is closed, that is a no, unless it was the button.
        store.set(appMicrophonesAtom, { ...store.get(appMicrophonesAtom), [key]: false })
        navigator.openOverlay("app-microphone", { param: key })
      }
    }
    return store.sub(appMicrophonesAtom, () => places.forEach(({ node }) => node.apps.microphonesChanged()))
  }, [store, places, navigator])
}
