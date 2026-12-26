# The website

[veynode.com](https://veynode.com/): the home page and a page for each thing that needs more room (`src/routes/`), written in full by the build (TanStack Start, prerendered), served as plain files by the Cloudflare Worker `veynode-website`.

```sh
bun run demo      # the app that runs in the page, into dist/demo: once, and when the app has changed
bun run dev       # http://localhost:5341
bun run build     # the page, into dist/site
bun run preview   # that build as Cloudflare serves it
bun run deploy    # demo, build, and out to veynode.com
```

- `src/sections/` is what the page says, `src/parts/` the pieces several sections have, `src/seo.ts` what search engines and shared links show. All of it is in the HTML; without JavaScript the page is still there to read.
- The home page shows the bench, several computers, naming one with @, and the phone. Everything else has a page of its own and a card in `src/sections/Further.tsx`: keep the home page at about fifteen screens.
- A page about one thing, such as `/remote-desktop`, answers one question people search for: `src/sections/RemoteDesktop.tsx`, a route with `topicHead`, and a line in `vite.config.ts`, `public/sitemap.xml` and `public/llms.txt`. What it says of others has its source and its date.
- `src/scene/` is what moves, and starts in the browser only (`src/client.ts`). `client.ts` picks the script by the ids on the page: `scroll.ts` and `parts.ts` for the home page, `phone.ts` for `/web-app`, `apps.ts` for `/mcp-apps`, `letters.ts` for `/self-hosting`. React writes the page in the build and is not in the browser at all.
- To stay smooth: what goes with the page lies in it and is not `fixed` and moved after the scroll by a script, which comes a picture late (the stickers, `scene/fly.ts`), a frame with the app starts only when a hand comes to it (a mouse that is moved, not one that the page scrolls by under; or, for two of them, when somebody has stopped to look), all is measured before anything is written, and no `filter` is on what moves.
- Behind the bars of Safari: nothing fixed reaches the edges of the screen, and what is pinned is higher than it (`.pin` in `styles.css`).
- The frames are the real web app. `demo/build.ts` builds it from the last commit with a few places changed, and says so when a place is no longer there. `src/node/` is the computer it talks to, made up in the page: nothing goes to a network. `public/demo/pages/` are Apps as they answered once, `public/pictures/` what stands in a frame until the app is there.
- Scripts are kept by a browser for ten minutes and not for ever (`public/_headers`): during a deploy a new page can come before its scripts, and a "not found" that is kept leaves that visitor with a dead page.
- Each page may load only what its policy names (`vite.config.ts`): its own scripts by their hashes, and nothing of another host. The policy goes into `_headers` with the build, so `bun run dev` has none: try something new that loads or runs anything with `bun run preview`.
- What others made is in `public/credits.txt`.

## Addresses

Cloudflare takes the most exact route, and `veynode.com` has several Workers:

| Address | Worker |
| --- | --- |
| `app.veynode.com` | the app and its gateway, `apps/web` and `apps/relay-cf` |
| `veynode.com/next*` | the same two, at the address before |
| `veynode.com/app*`, `/api/*`, `/mesh/*`, `/ws/*` | the gateway of the Veynode before this one |
| `veynode.com/releases/*`, `/install.sh`, `.ps1`, `.cmd`, `.exe` | `veynode-updates`: programs of the Veynode before that are installed ask there for updates |
| `veynode.com/plugins*` | the website before this one, at old.veynode.com, for the same programs |
| `www.veynode.com/*`, `old.veynode.com/*`, `veynode.com/download*`, `/enterprise*`, `/infrastructure*`, `/engineering*` | `veynode-hosts`, beside the website before (`src/hosts.ts` there): `www` and earlier addresses go to the page there is now, and the pages of old stay out of search engines |
| everything else | this one |

So no file here may begin with `/app`, `/api`, `/next`, `/plugins`, `/releases`, `/install.` or one of those four.
