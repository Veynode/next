# @veynode/relay-cf

The Cloudflare Worker at beta.veynode.com. Today it has the accounts; the relay comes here too.

An account is an email address and the devices signed in with it. It gives nobody control of a computer: which other one may come in is decided on each computer, by its key (`apps/node/src/server/computers.ts`).

- `src/accounts.ts`: signing in with a mailed code, on better-auth and D1. There is no password. A device shows its key when it signs in, and holds the token of its session; removing it ends that session. Deleting the account takes a new code.
- `src/index.ts`: the addresses, one line each. What they take is in `packages/protocol/src/account.ts`.
- `src/mail.ts`: the mail, over Cloudflare Email Sending.
- `migrations/`: the tables. One that was deployed is never changed, a new one is added.

`bun run dev` runs it on 127.0.0.1:11480 with a database of its own, and prints the codes instead of mailing them. Start the node with `VEYNODE_ACCOUNTS=http://127.0.0.1:11480` to use it.

`bun run deploy` changes the tables, then deploys. The secrets are set there, and stay: `AUTH_SECRET`, 32 random bytes, signs the sessions, so another one signs everybody out; `MAIL_FROM` is an address on a domain that Email Sending may send from. `bunx wrangler secret put` changes one.
