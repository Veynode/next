# Veynode

One interface for the coding agents, terminals and remote desktops on all your computers. It uses the agents you have: Claude Code, Codex, OpenCode and Antigravity, with their own sign-in.

```bash
npm install -g @veynode/cli
vn
```

Or without npm: `curl -fsSL https://veynode.com/next/install.sh | sh`. It runs on macOS 13 or later with Apple silicon, and on Linux (x64 and arm64, with glibc). To show the screen of a Linux computer with X11, first run `npm install -g screen-relay && screen-relay install` there.

`vn` prints an address with a key. Open it in a browser on that computer, which remembers it. Leave the terminal open; Ctrl+C ends Veynode, but not the terminals you have open in it. `vn join <code>`, while `vn` runs there too, connects a computer without a screen to another one on the same network: Settings, Computers makes the code.

`vn desktop` opens Veynode in a window of its own. The first time it gets Electron for that (121 MB, 271 MB on the disk), which also shows web pages in a tab beside a chat, such as what the agent is building. In a browser those tabs can use Chrome, Edge, Brave or Chromium instead, where one is installed: Settings, Browser.

From anywhere else, open [veynode.com/next](https://veynode.com/next) and sign in there and on the computer (Settings, Account, or `vn login`) with the same email address. The first time both show a number: allow the browser on the computer, or with `vn allow <number>` where there is no screen. What the two say to each other is encrypted from end to end; the relay between them cannot read it.

Claude Code also needs Anthropic's Claude Agent SDK here, which is not ours to pass on. The first time you use Claude Code in Veynode, it gets the SDK from npm (1.7 MB) and keeps it in `~/.veynode/claude-agent-sdk`; Anthropic's terms apply to it. `VEYNODE_REGISTRY` names a mirror of npm, for this and for the script above.

To update, install it again, then end `vn` and start it anew. To remove it, `npm uninstall -g @veynode/cli`, or delete `~/.veynode/program` and `~/.local/bin/vn`. Your chats are in `~/.veynode/node`.

## Working on it

```bash
bun install
bun run dev:web   # the web app only, http://127.0.0.1:5330
bun run dev       # the web app and node together: start here to work with an agent
bun run check
```

[AGENTS.md](AGENTS.md) describes the layers and where a change goes; `bun run check` holds the code to them ([scripts/check-deps.ts](scripts/check-deps.ts)). [RELEASES.md](RELEASES.md) is how a version gets to people.

## Licence

[AGPL-3.0-only](LICENSE): use it, change it and pass it on, and give your changes under the same licence, also to those who only use them over a network. The name and the logo are not part of it ([NOTICE](NOTICE)). A pull request comes under the [contributor licence agreement](CLA.md).
