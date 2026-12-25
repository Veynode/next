# Working in Veynode

One interface for the coding agents, terminals and desktops on all your computers. Bun and TypeScript, React on the web.

## Layers

Code imports from its own layer and the ones below it: never upwards, never sideways, never past a package's `exports`. `scripts/check-deps.ts` has the tables, which between workspaces allow less than this order, and its errors say what to do instead. Do not change a table or a list to get past a check: ask first.

**Workspaces**, top first. `apps/web` and `apps/node` never import each other: what both know is in `protocol`.

- `apps/web`: the web app. `apps/node`: the daemon on each computer, which runs the agents and serves their sessions.
- `apps/git`: Git, an MCP App that comes with Veynode. The node starts it as a program of its own; nothing imports it.
- `apps/website`: the website at veynode.com, with the web app running in it on a made-up node. Nothing imports it.
- `apps/relay-cf`: the Cloudflare Worker that is the gateway at veynode.com/next. Nothing imports it.
- `packages/chat`: a session's log → timeline → chat components, from props only.
- `packages/ui`: the design system. No data, no routing, nothing about the app.
- `packages/navigation` → `packages/keyboard`, and `packages/virtual-list`: generic, nothing about the app.
- `packages/protocol`: what web and node say to each other. Only web-standard APIs, as in the three below: they run on Bun, on Cloudflare Workers and, all but `relay`, in browsers.
- `packages/relay`: the gateway where the devices of an account meet, whatever runs it: the accounts, the list of devices, the relay.
- `packages/link` → `packages/crypto`: what a device asks of the gateway, and the encrypted connection between two of them.

**`apps/web/src`**, top first:

1. `routes/`: the one table of pages, declarations only → `overlays.ts`: the one table of dialogs.
2. `features/<name>/`: the pages and their parts. A feature may use `agents` (sessions and folders) and `bench` (the panel beside a session), and `agents` may use `bench`; no other feature uses another.
3. `shell/`: the frame, and the parts every page shares.
4. `data/`: the stores, and the only connection to the node; it draws nothing. `navigation.ts`: the page stack.

**`apps/node/src`**, top first: `main.ts` and `main/` (each command, and the gateway of one's own) → `server.ts` (the WebSocket: a line for each request, no logic) and `server/` (the other computers) → `acp/` (agents and their sessions) → `mcp/` (MCP servers and their Apps) → `bench.ts` and `bench/` (its terminals, the desktop, web pages), `folders.ts` → `store/` (what is on disk), `programs.ts` (what is installed).

**`apps/git/src`**: `main.ts` → `page/` (runs in a browser), `server/` → `git.ts`.

**`packages/chat/src`**: `agent/` → `transcript/`, `apps/` → `parts/`, `composer/` → `room/`, `model.ts`. **`packages/ui/src`**: `ai/`, `composer/` → `diff/`, `face/` → `primitives/`, `sticker/`, `motion/` → `hooks/`, `lib/`. **`navigation`, `keyboard`**: `react` → the core, which knows no React.

## Where a change goes

- **A request to the node**: its schema in `packages/protocol/src/requests.ts`, then `bun run typecheck` names the next file (`Results` in `messages.ts`, the answer in `server.ts`). It raises `PROTOCOL_VERSION`; what changes a request or an event that is there, `OLDEST_PROTOCOL` too: [README](packages/protocol/README.md#messages). Pages read what the node keeps telling with the hooks of `data/node.ts`; what they ask once is a query in the `queries.ts` of their feature, or a `nodeMutation` of `data/queries.ts` (react-query).
- **A setting of the computer**: `Config` and its default in `packages/protocol/src/config.ts`, a line in `settings` of `requests.ts`, a row in `features/settings/`.
- **State**: what one component uses is its `useState`. What several share is a jotai atom beside them; one that is still there next time is a `savedAtom` of `shell/use-saved.ts`.
- **A page**: a file in `routes/` like `overview.tsx`, or like `new.tsx` for one with a chat, a bench, a screen or settings in it: its code then loads after the first script, which every page waits for. The page itself is in `features/`. Then `bun run --cwd apps/web build` writes `routeTree.gen.ts`; never edit that by hand.
- **A dialog**: the component in its feature, a line in `overlays.ts`, opened with `openOverlay`.
- **A release**: [RELEASES.md](RELEASES.md).
- **A look**: `packages/ui/src/styles/` by `data-slot`, not the classes in a component. `packages/ui/src/index.ts` lists the parts there are: use one before writing one.

## Rules

- The build renders every page without a window, storage or user data (SSG): read those in effects or behind a check, never plainly while rendering. `bun run check` builds them.
- Navigate with `useAppNavigator()` and the stack's `Link`; no `<Outlet />`. Never put a URL together by hand: `navigator.href()`, `usePage()`. Never add a second stack, context or table that tracks pages.
- Before a page (an error or a loading one is one too: all of them reach the edges of the screen), an overlay or a menu, run ``grep '`page`' packages/navigation/RULES.md``: those lines are yours, the rest is done for you. For a field use `Input`, `Textarea` or `Composer` of `@veynode/ui`, and run the same on `packages/keyboard/RULES.md`; for a bottom bar or anything else that moves with the keyboard, read its section 3 too. Before a list that can get long, read `packages/virtual-list/RULES.md`.
- A new package only when two workspaces need it or it crosses a runtime boundary; otherwise a feature folder in the app.
- A workspace holds only what it ships: no prototypes, demo data, screenshots, one-off scripts or unused code. Mockups go in `apps/mockup` (local, not in git).
- Everything is in English: UI, comments, docs, test data, except characters a test or demo is about.

## Fast, and with few tokens

- Read only what the task touches; the layers above say where that is. `ARCHITECTURE.md` (local, not in git) is for a new workspace or a new folder in `src`, a README for changing that package.
- While working: `bun run test <path>` for what you changed (a bare `bun test` also finds the mockups). Once, at the end: `bun run check`, which runs everything in seconds and prints only what failed. `bun run fmt` formats.
- Test only logic that can go wrong unseen (parsing, state, order, protocol, files, Git) and bugs you fixed: one test per behaviour, in `<module>.test.ts` beside the code. No tests for components, styles, texts, constants, types or thin wrappers; no snapshots; no sleeping, but fake timers or a condition.
- Take a screenshot only when a layout changed: that page, at 390 and 1440 px.
- Several sessions may work in this folder. An error in a file you did not touch is theirs: leave it and say so.
