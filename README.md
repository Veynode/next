# Veynode

One interface for the coding agents, terminals and remote desktops on all your computers. It uses the agents you have: Claude Code, Codex, OpenCode and Antigravity, with their own sign-in.

```bash
npm install -g @veynode/cli
vn
```

Or without npm: `curl -fsSL https://veynode.com/next/install.sh | sh`. It runs on macOS 13 or later with Apple silicon, and on Linux (x64 and arm64, with glibc). To show the screen of a Linux computer with X11, first run `npm install -g screen-relay && screen-relay install` there.

`vn` starts Veynode and prints an address with a key. Open it in a browser on that computer, which remembers it. You can close the terminal: Veynode goes on in the background, and starts by itself when you log in. `vn stop` ends it, but not the terminals you have open in it; `vn status` says how it is, and `vn help` what else there is.

`vn desktop` opens it in a window of its own, and starts it if need be. The first time it gets Electron for that (121 MB, 271 MB on the disk), which also shows web pages in a tab beside a chat, such as what the agent is building. In a browser those tabs can use Chrome, Edge, Brave or Chromium instead, where one is installed: Settings, Browser.

Settings, Notifications has a device tell you when an agent waits for you or is done, also while Veynode is closed there. On an iPhone or iPad, add Veynode to the Home Screen first.

## From anywhere, and with more computers

Make an account at [veynode.com/next](https://veynode.com/next). It shows a line to paste on each of your computers, which installs Veynode there if need be and puts the computer into your account. By hand that is

```bash
vn login vn_…   # with a login code from the web app
vn login        # opens a page in the browser, where you sign in and add it
```

From then on every browser that you sign in there reaches all of your computers, and they reach one another. What they say to each other is encrypted from end to end, with keys that only your password or a passkey opens: the gateway between them knows which devices you have, and can neither read along nor let another one in. So keep the recovery code that comes with the account. `vn logout` takes a computer out again.

## A gateway of your own

The gateway has the accounts, the list of your devices and the relay between them. Instead of the one at veynode.com you can run your own, on any computer that the others reach:

```bash
vn start --gateway --gateway-url https://gateway.example.com
```

It listens on 127.0.0.1:11480, for something that brings the https, such as Caddy (`reverse_proxy 127.0.0.1:11480`) or a tunnel: without https a browser gives a page no keys. Open the address in a browser and make your account there. Your computers join with the line it shows, or with `vn login --server https://gateway.example.com`. Set `VEYNODE_ACCOUNT_OPEN_SIGNUP=0` for that command, and only the first account can be made. It sends no mail: the link to a new password is in `vn logs`. `vn start --no-gateway` ends it. A gateway also brings the web app that you type your password into, so use only one whose owner you trust.

In a container, with a proxy on the host:

```bash
docker run -d --name veynode -p 127.0.0.1:11480:11480 -v veynode:/root/.veynode \
  -e VEYNODE_ACCOUNT_HOST=0.0.0.0 -e VEYNODE_ACCOUNT_TRUST_PROXY=1 \
  node:24-slim npx -y @veynode/cli start --foreground --gateway --gateway-url https://gateway.example.com
```

`VEYNODE_ACCOUNT_TRUST_PROXY=1` believes the proxy who asks (`X-Forwarded-For`), so only a proxy may reach the port. Its data is in `/root/.veynode/node/gateway`, and what it says in `docker logs`.

## What it changes on your computer

Veynode changes no settings of Claude Code, Codex or another agent, and adds no hooks or skills to them: an agent that you start elsewhere knows nothing of it. An agent in Veynode tells it what it does over a connection of their own.

What Veynode keeps is in `~/.veynode`. Besides, there is the program, where npm or the script put it, and what starts it when you log in: a file in `~/Library/LaunchAgents`, or a user unit of systemd. The settings of an agent are its own, so one that you ask to change them can. `vn uninstall` takes the start away and says what else there is to delete.

## Good to know

Claude Code also needs Anthropic's Claude Agent SDK here, which is not ours to pass on. The first time you use Claude Code in Veynode, it gets the SDK from npm (1.7 MB) and keeps it in `~/.veynode/claude-agent-sdk`; Anthropic's terms apply to it. `VEYNODE_REGISTRY` names a mirror of npm, for this and for the script above.

To update, install it again, and then `vn restart`. To remove it, `vn uninstall`, which says what is left to do. Your chats are in `~/.veynode/node`; `VEYNODE_HOME` names another place than `~/.veynode`, and Veynode does not start by itself then.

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
