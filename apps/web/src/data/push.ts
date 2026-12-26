import type { PushAddress } from "@veynode/protocol"

import { KEPT_AS } from "./hosted"

type Key = Pick<PushAddress, "publicKey" | "privateKey">

const KEY = `${KEPT_AS}push-key`

const bytesOf = (text: string) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0))
const textOf = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "")

/** The key by which the push service knows the person's computers: this browser makes it, and only they get it. */
async function ownKey(): Promise<Key> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Key | null
    if (kept) return kept
  } catch {
    // Another one is made.
  }
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])
  const publicKey = textOf(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)))
  const { d: privateKey = "" } = await crypto.subtle.exportKey("jwk", pair.privateKey)
  const key = { publicKey, privateKey }
  // Where it cannot be kept this throws: the next page would have another key, and this address would be lost.
  localStorage.setItem(KEY, JSON.stringify(key))
  return key
}

const manager = async () => (await navigator.serviceWorker.getRegistration())?.pushManager

/** Brave comes with its push service off, and only the person can switch it on: the dialog `brave-push` says how. */
export class BravePushOff extends Error {
  constructor(options?: ErrorOptions) {
    super("Brave still has its push service off. Switch it on in Brave's settings, and restart Brave", options)
  }
}

/** A new browser takes some seconds. One whose push service it cannot reach may never answer. */
const MOST_MS = 30_000

async function subscribe(push: PushManager, applicationServerKey: Uint8Array<ArrayBuffer>): Promise<PushSubscription> {
  const late = new Promise<never>((_, reject) => setTimeout(reject, MOST_MS, new Error("It took too long")))
  try {
    return await Promise.race([push.subscribe({ userVisibleOnly: true, applicationServerKey }), late])
  } catch (error) {
    console.warn(error)
    // What the browser says is an `AbortError`, as if the person had not wanted it.
    if ("brave" in navigator && error instanceof DOMException && error.name === "AbortError")
      throw new BravePushOff({ cause: error })
    throw new Error("This browser cannot reach its push service", { cause: error })
  }
}

async function read(): Promise<PushAddress> {
  const push = await manager()
  if (!push) throw new Error("Veynode is not kept in this browser yet. Reload the page, and try again")
  const key = await ownKey()
  let found = await push.getSubscription()
  const { applicationServerKey: known } = found?.options ?? {}
  if (found && !(known && textOf(new Uint8Array(known)) === key.publicKey)) {
    await found.unsubscribe()
    found = null
  }
  found ??= await subscribe(push, bytesOf(key.publicKey))
  const { endpoint, keys: { p256dh = "", auth = "" } = {} } = found.toJSON()
  if (!endpoint) throw new Error("This browser gave no address for notifications")
  // Some write the `=` at the end.
  return { endpoint, p256dh: p256dh.replace(/=+$/, ""), auth: auth.replace(/=+$/, ""), ...key }
}

let last: Promise<unknown> = Promise.resolve()
/** One after the other: two at once would each make a key. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(work)
  last = next.catch(() => {})
  return next
}

/** Where this browser can be reached while no page is open. The person has allowed notifications before. */
export const pushAddress = () => inTurn(read)

/** Nobody reaches it any more, also a computer that is off now. Gives the address it had. */
export const endPush = () =>
  inTurn(async () => {
    const found = await (await manager())?.getSubscription()
    await found?.unsubscribe()
    return found?.endpoint
  })
