# @veynode/git

Git as an MCP App: a server on standard input and output, and the page its tool `changes` brings. Veynode comes with it, starts it and shows it in the bench of a chat; it can be uninstalled in Settings. It knows nothing of Veynode, and nothing imports it.

- `src/main.ts`: the program.
- `src/server/`: `command.ts` runs Git, with fixed arguments and never through a shell; `repository.ts` is what can be asked and done, and `history.ts`, `stashes.ts`, `blocks.ts` (a file with some of its changes) and `index-lock.ts` do a part of that for it; `watch.ts` looks again when something in the folder changes; `folders.ts` keeps the repositories somebody looks at, and lets go of them a while after the last question; `tools.ts` has the tools and the page's address. The tools are for the page only: an agent has Git itself.
- `src/page/`: the page, of `@veynode/ui`. `host.ts` talks to whoever shows it, as [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) has it; `store.ts` has all it knows. The host opens it with a `folder`, and a `chat` to keep the person's own words apart.
- `src/git.ts`: what both say to each other.

**News.** MCP has none from a server to its App. So the page calls `changes` with the state it has, and the answer comes when there is another, or after 25 seconds. An agent may write all the time: then the repository is looked at once a second, and each look starts three or four processes of Git. What the rest depends on is remembered with its answer (`#once` in `repository.ts`): keep it so when you add something to the status.

**What Veynode adds to the standard**, and any other host does not: `veynode/edits` in the host's context, the files the agent changed in the conversation with their counts, for the list "From this chat" (null while the conversation is still being read); the request `veynode/edits` with a `path`, which the page sends when such a file is opened, for the texts of its edits; the request `veynode/add-files` with `files`, each a `path` on the computer, and with a `text` only those lines of it, which puts them into the chat's composer (`src/page/selection.ts`), and `veynode/takes-files` in the context, true where there is a chat for them; `veynode/shown` in the context, false while the page is kept out of sight and needs no news; and for the keyboard of an iPhone `veynode/field-middle` in the context, where a field has to stand as it takes focus, and the notification `veynode/notifications/typing`, that one got the focus or lost it (`src/page/keyboard.ts`).

**The history** is read some commits at a time (`use-history.ts`), and again when `refs` in the status is another one. Its graph (`graph.ts`) needs a commit before its parents, so Git is asked for that order. It is left out of what was searched and of one file's history: those have only some of the commits.

**Another branch** can be compared with the one that is checked out: its changes since both were the same, as a merge would bring them. **Blame** is a file's history by its lines, with what is not committed where the branch is the one here. A line that was only moved further in is still from who wrote it (`git blame -w`). Both are asked for again when they may be others, one question after the other (`use-asked.ts`).

**A commit** has the chosen files as they are now, whatever else is staged: the page does not show what is, and leaves it as it is. Of a file it can also have only some changes, or only some lines of one. The page says which lines those are and in which version of the file, the server puts the file together. Every commit is made from an index of its own (`#withIndex`), while the folder's is locked as Git locks it: an agent that commits at the same moment is told to wait, and neither takes back what the other did. A change that stays out is known by its lines (`page/blocks.ts`), so it stays out while an agent writes elsewhere in the file. Amend names the commit it replaces, for there may be a newer one by then.

**A force push** is what Push offers when the remote has commits that are not here, as after an amend of one that was pushed. The page lists those first. Git is asked for `--force-with-lease` and `--force-if-includes` (Git 2.30): with the first alone, a fetch would be enough to push over what somebody else has made.

**A stash** has the chosen files, new ones too. Git by itself would put along whatever else is staged, so this has an index of its own as well.

**A branch with another name** stops following the remote's of its old one: Git would refuse every push to that. The remote keeps it, and gets the new one with the next push.

**All or nothing.** A merge, a cherry-pick or a revert that meets a conflict is taken back at once, and the folder is as it was: this page cannot resolve one, an agent can. None is begun when it would go over a file that Git ignores: Git does that without a word. A stash is first merged without the folder (`git merge-tree`, Git 2.38), and only brought back when that and the files here leave room for all of it. A branch is only deleted when its commits are in another one.

**One file.** The sandbox lets a page load nothing, so `vite.config.ts` puts scripts and styles into one HTML of 1 MB. The languages that color the diffs would be 2 MB more: they are files beside the server, and the page reads one (`ui://git/language/<name>`) when it shows the first file in it. A dialog is in the page's own panel and covers no more than that.

`bun run build` writes `dist/main.js`, `dist/page.html` and `dist/languages/`, which the node runs. `bun run dev` does it again after every change; a tab that is opened anew has the new page, and the node has to start again for a new server.
