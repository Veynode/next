# @veynode/relay

The gateway: where the devices of an account meet. It has the accounts, the list of each one's devices, and the relay between them. It opens no port and no database itself, so it runs anywhere: `apps/relay-cf` is the one at veynode.com/next, `vn start --gateway` one of your own (`apps/node/src/main/gateway.ts`).

It can read the email address, what the passkeys are called (by default as the browser that adds them), which devices there are, from where they sign in, which of them connect, when, and how much they say. It cannot read the password, the account's root key, the names of the devices, or anything they say to each other. It can keep a device away, but let none in: the root key signs a certificate for each device and the list of those that were removed, and the devices look at both themselves (`packages/crypto`). Who runs a gateway also serves the web app of it, though, and a browser does what that says.

## What it answers

Everything is JSON, with the session's token in `Authorization: Bearer`. A refusal is `{ error, code? }`, or `{ message, code }` where better-auth says it. `AccountClient` of `@veynode/link` asks all of this.

- `/api/auth/…`: signing up, in and out, the password, login codes. No device hears the token of another's session. The password is the half that a device makes of it, never the real one. A new session's token is in the header `set-auth-token`; no cookie goes either way.
- `/api/keys/…`: the root key, in copies that only the password or the recovery code opens. `anchor` reads them. `bootstrap` keeps the first, `wrapped-root/pending` and then `wrapped-root/commit` replace the password's, `recovery-root` the recovery code's: what replaces one is signed by the root key. `reset` takes another root key, soon after the password was typed.
- `/api/devices`: this device is there. It says so at least once a day, or the relay does not take it any more. It is answered with the `Directory`. So is `/end`, which takes the list of the removed, signed by the root key, and ends their sessions first. `/leave` signs this one out.
- `/api/passkeys/add`, `/remove`, `/sign-in`, `/open`: what a passkey opens, sealed with what only the passkey gives.
- `/api/login/hand`, `/take`: a login code on its way from the page where a person lets a computer in to the `vn login` that waits there. It is sealed for a key of that computer, so the gateway cannot open it.
- `/api/controlled`, `/leave`: the same as `/api/devices` for a computer that is only controlled. It has no session: its own key signs what it asks. The `Directory` has these apart in `controlled`, as older versions must not take them for devices that they let in.
- `/api/login/ask`, `/asked`: before that, for a phone that scanned a computer: what its key is, sealed for the one in what it scanned. Anybody may ask, so it lets nobody in, there are so many from one address at most, and the first one to scan is the one the person is asked about.
- What programs from before ask to remove a device is refused with 410, and that they are too old for it.
- `/api/relay`: a WebSocket. What the device asks of it, and has signed, is in the protocols of the socket and not in the address, which would end up in logs; versions up to 0.2.0-beta.27 have it there, and are still taken. Shapes, words and closing codes are in `account.ts` and `gateway.ts` of `packages/protocol`.

What comes is read with the schemas in `deviceRequests` of `packages/protocol`, and is refused with 400 when it has another shape, a field too many or a text too long, and with 413 over 64 KB. Nothing is guessed or mended.

## Who may do what

Whose something is comes from the session or from a signature, never from what the request says.

| Who | What |
| --- | --- |
| Anybody | Sign up where the gateway takes new accounts, sign in, ask for a new password, open a passkey, wait for a login code |
| A device that is signed in | Its own account: the list, the copies of the root key, the passkeys, letting a device in. Of the names it gets only what is sealed |
| The same, with the root key's signature | Remove devices, and replace the root key's copies |
| The same, with the password typed again | Change it. Delete the account, at veynode.com also with the link that is mailed |
| A computer that is only controlled | Say that it is there, keep its line, answer calls, leave |
| A device in the list, with its own signature, that said within a day that it is there | Call a computer of its account through the relay |
| Whoever runs the gateway | What stands in its database (above). There is no page and no request for that |

What a device may do on a computer, that computer decides: `apps/node/README.md`, `src/server/devices.ts`.

## What holds up whoever guesses or floods

| What | How often | For whom |
| --- | --- | --- |
| Sign in, sign up, change the password | 3 in 10 seconds | a network address |
| Wrong passwords | 50 in an hour | an account, from everywhere together |
| Ask for a mail | 3 in a minute | a network address |
| Letting in by scan | 20 that wait, each for 10 minutes | a network address |
| All else under `/api/auth/` | 100 in 10 seconds | a network address |
| Devices, passkeys | 200, 20 | an account |
| Calls through the relay | 64, of one device 48 | an account |

Nobody can lock a person out with wrong passwords for long: what is signed in stays so, a sign-in from a network address where the account is signed in is still taken, a new password by mail ends the wait, and otherwise it is over after an hour. Without an account an email address gets the same answer, so nobody learns which ones have one. The accounts of veynode.com also limit mail: 3 in an hour and 5 in a day to one address, 10 in a day asked for by one network address, and a number for all together.

A password has 12 characters or more, does not contain what stands before the @ of the email address, and is none of the 5000 most used of that length. That is looked at before the device makes its half of it, as the gateway never sees it (`passwordProblem` in `packages/crypto`).

## What a removed device can still do

A computer has the root key, and could certify itself again under another name. What keeps it out is that it has no session. So a gateway with accounts of its own ends with it every session that no listed device has, and every login code. The one at veynode.com ends only the sessions that the device, and one whose certificate ran out, came with: the others may be the Veynode before, which has the same accounts. A computer that somebody took on purpose can have made itself another one there.

And at both a device or a passkey that it added while it was in the account stays. The person sees them in the lists, and can remove them too. A device is in the list only while its certificate is good, and a computer says itself how long that is. One that is in no list any more loses its session with the next device that is removed.

## What is where

- `src/gateway.ts`: the addresses, and who may ask.
- `src/accounts.ts`: `Accounts` is what a gateway needs of them, `OwnAccounts` has them itself, on better-auth, with `src/login-codes.ts`, `src/password-tries.ts` (how often a password is guessed for one account, from everywhere together) and `src/roots.ts` (the copies of the root key). It sends no mail: whoever runs it gets the link to a new password.
- `src/upstream.ts`: `accountsOf` asks the Veynode before for them, where they stay. Its links in mails lead to `/verified` and `/reset` of the web app here.
- `src/devices.ts`: the devices and passkeys. A device is there with one session, and no other one can take its place. A device goes when its session ends, when it is removed, or when the account has another root key.
- `src/relay.ts`: the relay for one account, on the sockets that the host has. A computer that wants to be reached keeps one open, its line. A device that calls it waits until it has opened another one for the call; from then on each message goes from one to the other as it is.
- `src/database.ts`: the little it needs of SQLite, and the tables.
