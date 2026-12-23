# @veynode/git

Git as an MCP App: a server on standard input and output, and the page its tool `changes` brings. Veynode comes with it, starts it and shows it in the bench of a chat; it can be uninstalled in Settings. It knows nothing of Veynode, and nothing imports it.

- `src/main.ts`: the program.
- `src/server/`: `command.ts` runs Git, with fixed arguments and never through a shell; `repository.ts` is what can be asked and done; `watch.ts` looks again when something in the folder changes; `folders.ts` keeps the repositories somebody looks at, and lets go of them a while after the last question; `tools.ts` has the tools and the page's address. The tools are for the page only: an agent has Git itself.
- `src/page/`: the page, of `@veynode/ui`. `host.ts` talks to whoever shows it, as [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) has it; `store.ts` has all it knows. The host opens it with a `folder`, and a `chat` to keep the person's own words apart.
- `src/git.ts`: what both say to each other.

**News.** MCP has none from a server to its App. So the page calls `changes` with the state it has, and the answer comes when there is another, or after 25 seconds.

**What Veynode adds to the standard**, and any other host does not: `veynode/edits` in the host's context, the files the agent changed in the conversation with their counts, for the list "From this chat" (null while the conversation is still being read); the request `veynode/edits` with a `path`, which the page sends when such a file is opened, for the texts of its edits; the request `veynode/add-files` with `files`, each a `path` on the computer, and with a `text` only those lines of it, which puts them into the chat's composer (`src/page/selection.ts`), and `veynode/takes-files` in the context, true where there is a chat for them; `veynode/shown` in the context, false while the page is kept out of sight and needs no news; and for the keyboard of an iPhone `veynode/field-middle` in the context, where a field has to stand as it takes focus, and the notification `veynode/notifications/typing`, that one got the focus or lost it (`src/page/keyboard.ts`).

**One file.** The sandbox lets a page load nothing, so `vite.config.ts` puts scripts and styles into one HTML of 1 MB. The languages that color the diffs would be 2 MB more: they are files beside the server, and the page reads one (`ui://git/language/<name>`) when it shows the first file in it. A dialog is in the page's own panel and covers no more than that.

`bun run build` writes `dist/main.js`, `dist/page.html` and `dist/languages/`, which the node runs. `bun run dev` does it again after every change; a tab that is opened anew has the new page, and the node has to start again for a new server.
