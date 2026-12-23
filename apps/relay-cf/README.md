# @veynode/relay-cf

The Cloudflare Worker with the accounts and the relay. Computers ask it at beta.veynode.com, the web app at veynode.com/next/api/.

An account is an email address and the devices signed in with it. It gives nobody control of a computer: which other computer or browser may come in is decided on each computer, by its key (`computers.ts` and `browsers.ts` in `apps/node/src/server`).

- `src/accounts.ts`: signing in with a mailed code, on better-auth and D1. There is no password. A device shows its key when it signs in, and holds the token of its session; removing it ends that session. Deleting the account takes a new code.
- `src/hub.ts`: the relay, one Durable Object for each account. A computer that wants to be reached keeps a WebSocket to it, its line. A device that calls one waits until that has opened a second socket for the call; from then on each message goes from one to the other as it is. They are encrypted from end to end (`packages/link`): the relay sees which devices connect, when, and how much. A device opens a socket with an address it signed (`packages/protocol/src/relay.ts`), and one that is signed out loses its sockets at once. Nothing is stored, and what a socket is stands in its tags, since the object leaves the memory while they are quiet.
- `src/index.ts`: the addresses, one line each. What they take is in `packages/protocol/src/account.ts`.
- `src/mail.ts`: the mail, over Cloudflare Email Sending.
- `migrations/`: the tables. One that was deployed is never changed, a new one is added.

`hub.test.ts` runs the Worker itself, in Cloudflare's runtime. `bun run dev` runs it on 127.0.0.1:11480 with a database of its own, and prints the codes instead of mailing them. Start the node with `VEYNODE_ACCOUNTS=http://127.0.0.1:11480` to use it.

`bun run deploy` changes the tables, then deploys. The secrets are set there, and stay: `AUTH_SECRET`, 32 random bytes, signs the sessions, so another one signs everybody out; `MAIL_FROM` is an address on a domain that Email Sending may send from. `bunx wrangler secret put` changes one.
