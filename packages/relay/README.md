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
| The same, with the root key's signature | Remove devices, replace the root key's copies, and set a new password without the one before |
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
| Set a password with the root key | 5 in a minute | a network address |
| Ask for a mail | 3 in a minute | a network address |
| Letting in by scan | 20 that wait, each for 10 minutes | a network address |
| All else under `/api/auth/` | 100 in 10 seconds | a network address |
| Devices, passkeys | 200, 20 | an account |
| Calls through the relay | 64, of one device 48 | an account |

Nobody can lock a person out with wrong passwords for long: what is signed in stays so, a sign-in from a network address where the account is signed in is still taken, a new password by mail ends the wait, and otherwise it is over after an hour. Without an account an email address gets the same answer, so nobody learns which ones have one. The accounts of veynode.com also limit mail: 3 in an hour and 5 in a day to one address, 10 in a day asked for by one network address, and a number for all together.

A password has 12 characters or more, does not contain what stands before the @ of the email address, and is none of the 5000 most used of that length in lists of passwords that got out. Nor may it have the one word in it that belongs to this place, "Veynode". That is looked at before the device makes its half of it, as the gateway never sees it (`passwordProblem` in `packages/crypto`).

## The ways in

There are no others, and each needs one thing only: there is no second factor yet.

| Way | What it takes | How long |
| --- | --- | --- |
| Password | The half of it that the device makes. At veynode.com the address has to be confirmed first | until it is changed |
| Passkey | The authenticator, and what it gives (PRF). It opens a sealed copy of the password's half, so the limits above hold here too | until it is removed, or the password changed |
| Login code | 130 random bits from a device that is signed in | once, 10 minutes |
| A computer or phone that waits to be let in | A yes on a device that is signed in | 10 minutes |
| Link in a mail | Only lets the person choose another password. The root key then still needs the recovery code, or the person starts over | once, 1 hour |
| Recovery code | 120 random bits, after a new password. It counts once: the person gets another one | until it is used or replaced |

The password is asked for once more to change it, to add a passkey, to make a recovery code and to delete the account. The email address cannot be changed.

A computer that is signed in keeps the root key, so it can set a new password without the one before, the mail or the recovery code (`root-password`): the root key signs it, once for the copy that is there. Every session and login code ends with that, and the other devices sign in again with the new password. So whoever can use such a computer can do this too. At veynode.com a mail tells the person. No browser can: `AccountClient` refuses it, and no device can ask it of another one's node.

## Sessions

- A session ends after 30 days without use, and begins anew with each day it is used. It has no longest life. NIST SP 800-63B wants a new sign-in every 30 days at this level (AAL1 as a recommendation): this is a tool for a person's own devices, some of which are computers that nobody sits at, and each one is in a list where the person sees and removes it.
- An account may have any number of sessions, and 200 devices. One more is refused, and none is ended for it.
- A session ends when its device signs out or is removed. A new password by mail, or set with the root key, ends all of them, and the login codes. When the password is changed in Settings the person chooses whether the other browsers go. Deleting the account ends all.
- No other service signs people in here (no SSO), and this one signs nobody in elsewhere, but for the Veynode before, which has the same accounts and sessions.
- Whoever runs the gateway can end them: [RELEASES.md](../../RELEASES.md#when-somebody-finds-a-weakness).

## What is written down

One line of JSON for each sign-in, sign-up and sign-out, each change of a password, a key, a passkey or a device, and for everything that is refused (`src/audit.ts`): what, the answer, the network address, the account where it is known, and short hashes of the email address and the session, which show what belongs together. Unexpected errors come with it, and mail that could not be sent. Passwords, tokens, codes, keys, names, email addresses and what devices say to each other are never in it; the one exception is the gateway of one's own, which has no mail and so writes the link to a new password.

| Where | Kept | Who reads it |
| --- | --- | --- |
| veynode.com: Workers Logs of Cloudflare, with the time in UTC | 7 days at most | whoever runs Veynode, signed in at Cloudflare. Nobody can change a line |
| A gateway of one's own: `veynode.log` in Veynode's folder, with the time in UTC | until it is over 5 MB | the person whose computer it is |

A computer writes its own `veynode.log`, about itself and never sent anywhere.

## What needs how much care

| What | Where it is | How it is kept |
| --- | --- | --- |
| **Opens everything**: root key, private keys of devices, password, recovery code | On the person's devices. The gateway has only sealed copies of the root key | Never in a log, an address or an answer. In a browser as keys that no script can read, on a computer in files that only the person's account can read. Gone when the device signs out |
| **Signs in**: session tokens, login codes, links | The device, and the gateway's database | In headers only, codes as hashes, all with an end. In a log only as a hash |
| **What people say and do**: chats, files, screens | On the person's computers, and the last 40 chats and what is not sent yet in their browser, so that they open at once | Encrypted from end to end on the way. Cleared in the browser when nobody is signed in. The gateway never has any of it |
| **Who they are**: email, network addresses, kinds of browser, when a device was there | The gateway's database and its log | Only over TLS, `no-store`, for the times on the [privacy page](https://veynode.com/privacy) |
| **Public**: the app, the list of Apps | Anywhere | `nosniff`, and hashes for what is installed |

## Whom it asks

The gateway asks nobody but its own database and, at veynode.com, the accounts of the Veynode before, over a binding that has no address. That one sends mail through Cloudflare. No address that a person gives is ever asked for by a gateway. What a computer asks is on the privacy page; what a person or an agent gives it (an MCP server, a web page, a gateway) it asks as that person's program.

## What costs much

| What | How it is held |
| --- | --- |
| Argon2id (64 MB, about a second) | Only on the person's device, never at the gateway |
| Passing on what devices say | 2 MB in a message, 4 MB waiting for one end, 48 MB for all of an account, then that connection ends |
| Lists of devices | 200 for an account, 64 KB in a request |
| Mail | The limits above, and what is over is refused and not kept waiting |

When the relay is away, computers in one network still reach each other, and everything on a computer goes on. When the accounts are away, what is signed in stays so, and what cannot be looked at is refused, never let through.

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
