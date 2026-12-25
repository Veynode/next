# @veynode/relay-cf

The gateway at veynode.com/next, as a Cloudflare Worker. What a gateway is and answers is in [packages/relay](../../packages/relay/README.md); here is only what is special about this one.

- `src/index.ts`: the accounts are those of the Veynode before. Its Worker, `veynode-cloud-gateway`, has them and mails the links, and is asked over the binding `ACCOUNTS` like by any client, as `https://veynode.com`. Nobody tells this one when an account is deleted there. Who asks for that here gets a link by mail, so the hub of the account looks from then on, at least once a minute for as long as the link is good, and forgets the devices and passkeys once it is gone. For those deleted in the Veynode before it asks once a day about some that were quiet for a month. Programs up to 0.2.0-beta.3 still ask at beta.veynode.com: they hear that they are signed out, and to update.
- `src/hub.ts`: the relay, one Durable Object for each account. It leaves the memory while its sockets are quiet, so what a socket is stands in its tags, and pings are answered without waking it. All that is stored in it is that its account may be deleted soon.
- `src/devices.ts`: the devices, in D1.
- `migrations/`: the tables. One that was deployed is never changed, a new one is added. Nothing reads those from before `0003_gateway.sql`.

`hub.test.ts` runs the Worker itself in Cloudflare's runtime, with accounts that it makes up. `bun run dev` runs it at 127.0.0.1:11480/next with a database of its own; the accounts are then at `ACCOUNTS_URL`, by default `http://localhost:8787`, where the self-hosted account service of the Veynode before is. To work on anything else, a gateway of your own is less to start.
