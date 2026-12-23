# @veynode/protocol

The wire contract between a browser and the node on a computer: message schemas and version number. Depends on no internal package.

## Why ACP

What an agent says travels as the [Agent Client Protocol](https://agentclientprotocol.com) (v1) has it, unchanged but for long texts nobody looks at (below). ACP covers what a coding chat shows: text, thoughts, tool calls with diffs and terminals, plans, permission requests, questions, modes and models. Claude Code and Codex both have an official adapter. The types come from its SDK (`src/acp.ts`).

Not the AI SDK's UI messages: they have no diffs, terminals or permission options, so an agent's work would be lost on the way. AI Elements only draws; it needs no protocol.

ACP connects one client to one agent. Veynode adds what several pages looking at the same session need:

- **A log per session.** Every update, prompt, question and answer gets a number (`seq`). A page that comes back asks for what is after the last one it has, so a reload or a lost connection loses nothing.
- **Only the end of a long log.** With `part`, `session/open` gives a page the last 600 entries or some more, not days of work: a page puts all it has together again with every few words that come, and has it in its memory. `earlier` says that there is more, and `session/earlier` brings the part before that. A part begins where nothing after it is about something before it, such as the end of a call that began there, so parts can be put one before the other (`apps/node/src/acp/parts.ts`). A page whose reader is far up lets go of the end again, and `session/later` brings the part after what it still has. `session/pick` finds what a page needs of all the rest: the files that changed, the pictures and the Apps.
- **Long texts only when they are wanted.** What a tool brought back can be a whole file. `session/open` leaves it out of the calls that have ended (`src/left-out.ts`): of a text over 1,000 characters the beginning is there, of a long diff its counts, and `_meta.veynode.more` says so. `session/call` has the log of one call, whole. What still runs or waits for an answer is never cut, nor is a plan. `log` leaves out the same.
- **Pictures only when they are about to be seen.** A picture over 16,000 characters is in the log and in the waiting prompts by its name and its size (`src/pictures.ts`), so a row has its height at once. `session/picture` brings the picture, or a copy as large as it is drawn, on a channel. The agent and `session/unqueue` get the picture itself.
- **Many small pieces are few messages.** An agent says a few letters at a time. `log` brings what came within 64 ms together, and pieces of one text are one entry there and in `session/open`, with the `seq` of the first and `until` that of the last. What is waited for, such as a question or the end of a turn, goes at once.
- **A session before its first prompt.** `session/create` starts the agent, which then says what it can be set to: model, mode, effort. The session belongs to that connection and is in no list until `session/prompt` makes it one like the others.
- **Files in a prompt.** ACP can put a file into the prompt, but then an agent gets a PDF or a spreadsheet as a long text. `session/prompt` takes a `file`; the node keeps it on disk and gives the agent a `resource_link` to it, which is also what the log has. One that is on that computer already is a `path`: it is linked to where it is, so the agent changes that one and not a copy.
- **State beside the log** (`SessionState`): settings, commands, context use, waiting prompts, background tasks. Only the latest counts, so it is replaced.
- **Prompts written while the agent works.** They wait in `SessionState.queue`, as in Claude Code: when the tools that run now are done the agent gets them in the same turn (`_session/steering`, which the adapters agreed on and ACP does not have), or else together in the next one. Until then `session/unqueue` gives them back.
- **The bench.** The tabs beside a conversation are part of `SessionState`, so every device has the same ones. Which one is in front is each page's own, in its address.
- **Files.** `bench/open` with `file` opens a tab for one, and `file/read` has what is in it now: null while it is still the version the page knows, so a page can ask often. The node reads only what is in the session's folder, or what its agent wrote or linked to (`links.ts`). `file/list` has what is in the folders a page has open there, in the same way, and `file/find` the files by the words of their path.
- **Doing it by hand.** A `takeover` in the log is something the agent asks the person to do themselves, such as a sign-in with several steps, in a terminal beside the session or on the screen of its computer. It waits beyond the turn, in `Session.takeover` too, until `session/answer` says `handed_back`: done or not, and why.
- **Secrets.** A `secret` in the log is a password or a key the agent asks for without getting it: what it is, why, and the one place it goes to. It waits beyond the turn too. `session/secret` is the only message with what the person wrote, and the node does not repeat it: the log gets the answer `given`, done or not.
- **Side chats.** `bench/open` with `chat` makes a session with a `parentSessionId`, for a question that must not disturb the work, and asks its `prompt` if it has one. With its first prompt it becomes a copy of what its parent has said by then (`session/fork`), in the agent's mode that only reads. It goes with its tab.
- **Terminals.** A shell runs on the node, in a tab of the bench. `terminal/open` says up to where the page has its output, and the node goes on from there, so a page that comes back misses nothing it still keeps. Each piece of output says how large the terminal is and whether this page's emulator answers what programs ask. `terminal/create` makes a session that is a terminal: it has no `agent` and no conversation, its shell is `SessionState.terminal`, and all else is as in any session.
- **The desktop.** `hello` says whether the computer has one (`hasDesktop`). `desktop/open` puts its screen on a channel, in the messages of screen-relay, which node passes on unread. Without `control` a page only watches; one page has the control at a time, and that one also reads and writes the clipboard there (`desktop/clipboard`). `sound` says how a page can play what the computer plays, and `display` which of a Mac's displays it is. All pages see the same one, so another page loses the control when it changes.
- **Files for that computer.** `upload/start`, `upload/part` one after the other and `upload/end` put a file in the person's Downloads there; it never replaces one. What a page leaves unfinished is deleted when it goes.
- **Computer use.** `computer_use` says which session's agent uses the apps of the node's computer, or wanted to and what macOS did not allow. `computer_use/stop` ends that turn; `computer_use/status` says what is missing, and `computer_use/settings` opens the system's settings there. Whether agents may ask at all is in `config`.
- **Sessions from elsewhere.** `history/list` has those an agent knows and Veynode does not, and `history/import` makes one a session here, with its log.
- **MCP servers and Apps.** The node is the client of the servers the person added, and gives their tools to every agent. A tool that brings an App puts `app` into the log, with the id of the agent's call, and `app_result` when it is done (`src/apps.ts`). The App's page and what it asks for go through `app/*`; the node decides what it may do. `src/sandbox.ts` is the page an App runs in, with the rules it cannot take away, for whoever serves it. An App that comes with Veynode has its name as its id (`OWN_APPS`) and is opened with `bench/open`; Git is one, and has no messages of its own here.
- **The account.** A person's devices meet at a gateway, at veynode.com/next or one of their own. `account/*` signs a computer in and out, adds and removes devices, and is only for pages on the computer itself. The password goes no further than that computer. `src/account.ts` and `src/relay.ts` are what a gateway takes and says: they are for devices, and no page sends them to a node.
- **Other computers.** The event `computers` has those of the account, again only for pages on the computer itself. A page that shows another computer speaks to that one's node with the same messages, through its own (`/link?computer=<id>`). What it says before there is a way goes with it then; without one the socket closes with 1013.
- **Browsers from anywhere.** The web app of a gateway speaks to each node with the same messages too, encrypted, through the relay. It is a device of the account like a computer, so it has the account itself and asks no node for it.
- **What fills the context.** ACP only says how full it is. `session/context` asks for the parts; the answer is null for an agent that does not tell.

## Messages

JSON over one WebSocket, `/link`, and binary messages for terminals and the desktop.

| Direction | Shape |
| --- | --- |
| browser → node | `{ id, method, params }`, checked by `parseRequest` (`src/requests.ts`) |
| node → browser, an answer | `{ id, result }` or `{ id, error }` |
| node → browser, news | `hello`, `session`, `session_removed`, `folder_icons`, `servers`, `own_apps`, `config`, `computers`, `computer_use`, `desktop_closed`, `state`, `log` (`src/messages.ts`) |
| both ways, on a channel | `[u32 channel][payload]` (`src/channels.ts`): what a terminal prints, and what is typed; the desktop's messages, both ways |

The page picks a channel's number when it opens it, and says with `channel/ack` how much it has dealt with. The node sends only a little ahead of that: a slow page skips to what is printed now.

`hello` is the first message on every connection and has `PROTOCOL_VERSION`, and the oldest version that node speaks with. A page that is too old for it, or too new, stops there and says so.

Computers are not updated in the same minute, and one page shows the chats of all. So change by adding: a request, an optional field, an event, a kind of tab or entry. That raises `PROTOCOL_VERSION` alone, and what the other one does not know fails by itself, or is left out. Any other change raises `OLDEST_PROTOCOL` too, and cuts off every computer that is not updated yet: for the pages of other computers, and for the app at veynode.com/next/ from the day that is deployed with it.
