import { PASSKEY_INPUT } from "@veynode/link"
import { GATEWAY, type SignedInAs } from "@veynode/protocol"

import { account } from "./account"
import { kept } from "./kept"

/** Those of app.veynode.com are of the domain over it, so that who made one at veynode.com/next still has it. */
const RP = location.origin === GATEWAY ? "veynode.com" : location.hostname

/**
 * A passkey is asked for a secret (WebAuthn's PRF), which is the same each time and which nobody else can get, the
 * gateway neither. That opens the account's root key. So there is no challenge that a server would have to check: an
 * answer which somebody repeats, or makes up, opens nothing.
 */
const ASKED = { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: RP }
const SECRET = { prf: { eval: { first: PASSKEY_INPUT } } }

/** It belongs to a name, not to a number such as 127.0.0.1. */
export const hasPasskeys = (): boolean =>
  typeof PublicKeyCredential === "function" && !/^[\d.]+$|:/.test(location.hostname)

const secretOf = (passkey: PublicKeyCredential): Uint8Array<ArrayBuffer> | undefined => {
  const secret = passkey.getClientExtensionResults().prf?.results?.first
  return secret && new Uint8Array(secret as ArrayBuffer)
}
const bytesOf = (id: string) =>
  Uint8Array.from(atob(id.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0))
const CANNOT = "This passkey cannot unlock Veynode here. Use another one, such as your phone's"

/** `password`: whoever only has a browser that is signed in cannot add one. */
export async function addPasskey({ name, password }: { name: string; password: string }): Promise<void> {
  const { signedIn } = kept.now()
  if (!signedIn) throw new Error("You are signed out. Sign in again")
  const { challenge, rpId } = ASKED
  const made = await asked(
    navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { id: rpId, name: "Veynode" },
        user: {
          id: new TextEncoder().encode(signedIn.account),
          name: signedIn.email,
          displayName: signedIn.email,
        },
        pubKeyCredParams: [-7, -8, -257].map((alg) => ({ type: "public-key", alg })),
        // Whoever keeps one of these already would put the new one in its place.
        excludeCredentials: signedIn.directory.passkeys.map(({ credential }) => ({
          type: "public-key",
          id: bytesOf(credential),
        })),
        authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
        extensions: SECRET,
      },
    }),
  )
  let secret = secretOf(made)
  // Some tell it only to who signs in.
  if (!secret && made.getClientExtensionResults().prf?.enabled) {
    const allowCredentials = [{ type: "public-key" as const, id: made.rawId }]
    secret = secretOf(await ask(allowCredentials))
  }
  if (!secret) throw new Error(CANNOT)
  await account.addPasskey({ secret, credential: made.id, name, password })
}

export async function signInWithPasskey(): Promise<SignedInAs> {
  // Of none in particular, so the browser shows those that it has for this address.
  const found = await ask([])
  const { userHandle } = found.response as AuthenticatorAssertionResponse
  const secret = secretOf(found)
  if (!secret || !userHandle) throw new Error(CANNOT)
  return await account.signInWithPasskey({ secret, account: new TextDecoder().decode(userHandle) })
}

const ask = (allowCredentials: PublicKeyCredentialDescriptor[]) =>
  asked(
    navigator.credentials.get({
      publicKey: { ...ASKED, allowCredentials, userVerification: "required", extensions: SECRET },
    }),
  )

/** An `AbortError` when the person does not want to: nobody has to be told what they did themselves (data/queries.ts). */
async function asked(what: Promise<Credential | null>): Promise<PublicKeyCredential> {
  try {
    return (await what) as PublicKeyCredential
  } catch (error) {
    const { name } = error as Error
    if (name === "NotAllowedError") throw new DOMException("Cancelled", "AbortError")
    if (name === "InvalidStateError") throw new Error("There is a passkey for your account here already")
    throw error
  }
}
