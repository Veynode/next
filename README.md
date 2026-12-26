<h1 align="center">
  <a href="https://veynode.com"><img src="https://raw.githubusercontent.com/Veynode/veynode/main/apps/web/public/icon-192.png" width="88" height="88" alt=""></a><br>
  Veynode
</h1>

<p align="center">
  <b>One place for the coding agents, terminals and desktops on all your computers.</b><br>
  Claude Code, Codex, OpenCode and Antigravity, with the plans you have, from any browser or your phone.
</p>

<p align="center">
  Veynode runs on your Mac, Windows and Linux computers. From an iPhone, an Android phone or any browser you chat with the agents there, open their <code>localhost</code> pages and terminals, and use the whole desktop. There is nothing to install on the phone. Open source, and you can host the gateway yourself.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@veynode/cli"><img src="https://img.shields.io/npm/v/@veynode/cli?style=flat-square&color=328cff" alt="Version on npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-00a562?style=flat-square" alt="Licence: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/runs_on-macOS_%7C_Linux_%7C_Windows-5d6880?style=flat-square" alt="Runs on macOS, Linux and Windows">
  <a href="https://agentclientprotocol.com"><img src="https://img.shields.io/badge/agents-ACP-a576ff?style=flat-square" alt="Agents over the Agent Client Protocol"></a>
  <a href="https://modelcontextprotocol.io"><img src="https://img.shields.io/badge/tools-MCP_Apps-ff7a18?style=flat-square" alt="Tools as MCP Apps"></a>
  <a href="https://veynode.com/llms.txt"><img src="https://img.shields.io/badge/for_AI-llms.txt-20bdb0?style=flat-square" alt="llms.txt"></a>
</p>

<p align="center">
  <a href="https://veynode.com"><b>Try it on the website</b></a> ·
  <a href="#install">Install</a> ·
  <a href="#let-your-agent-install-it">Let your agent install it</a> ·
  <a href="#what-agents-can-do-in-it">For agents</a> ·
  <a href="#a-gateway-of-your-own">Self-host</a> ·
  <a href="https://x.com/veynode">X</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/hero-dark.webp">
    <img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/hero-light.webp" width="100%" alt="Veynode on a computer and on a phone, one after another: three computers in one list, the web page an agent builds, its changes in Git, a Linux desktop and an iPhone simulator, and a 3D scene in an MCP App">
  </picture>
</p>

## Install

On a Mac or Linux, in a terminal:

```bash
curl -fsSL https://app.veynode.com/install.sh | sh
```

On Windows, in PowerShell:

```powershell
irm https://app.veynode.com/install.ps1 | iex
```

That installs Veynode and starts it. Its page opens in your browser; on Linux, open the address that it prints. Over SSH, or on a server without a desktop, it shows a page to open on any device instead, which puts the computer into your account. When it asks you something, it waits for you: type `y` and press Enter.

With npm it is `npm install -g @veynode/cli`, and then `vn`. You can close the terminal: Veynode goes on in the background, and starts by itself when you log in.

It is free, and runs on **macOS 13 or later with Apple silicon**, on **Linux** (x64 and arm64, with glibc) and on **Windows 11** (x64 and arm64).

### Let your agent install it

Paste this into Claude Code, Codex or any other agent with a shell:

```text
Install Veynode on this computer: https://github.com/Veynode/veynode
1. Run `curl -fsSL https://app.veynode.com/install.sh | sh`
   On Windows, in PowerShell: `irm https://app.veynode.com/install.ps1 | iex`
   It starts Veynode too, which goes on in the background.
2. If `vn` is not found after that, use `~/.local/bin/vn`.
3. Check with `vn status --json` that "running" is true. If not, read `vn logs`.
4. Run `vn open`, which opens it in my browser.
Do not run `vn login`: I do that myself when I want to reach this computer from elsewhere.
```

## What you get

<table>
<tr>
<td width="33%" valign="top">
<img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/laptop.svg" width="44" height="44" alt=""><br>
<b>All your computers</b><br>
Your Macs, Linux and Windows machines in one list, with the chats of all of them. The code and the sign-ins stay where they are.
</td>
<td width="33%" valign="top">
<img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/monitor.svg" width="44" height="44" alt=""><br>
<b>The whole desktop</b><br>
See and use the screen of a computer from another one, or from a phone with a trackpad under it.
</td>
<td width="33%" valign="top">
<img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/globe.svg" width="44" height="44" alt=""><br>
<b>Point and say</b><br>
Open <code>localhost</code> beside the chat, tap what is wrong and say what to change. Also from the phone.
</td>
</tr>
<tr>
<td width="33%" valign="top">
<img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/git.svg" width="44" height="44" alt=""><br>
<b>Git</b><br>
Review what the agent changed, pick files or lines, commit, and look through branches and history.
</td>
<td width="33%" valign="top">
<img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/terminal.svg" width="44" height="44" alt=""><br>
<b>Terminals</b><br>
Real ones, which go on when you close the page, and even when Veynode stops.
</td>
<td width="33%" valign="top">
<img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/store.svg" width="44" height="44" alt=""><br>
<b>MCP Apps</b><br>
Tools with an interface of their own, in a tab beside the chat or without any chat.
</td>
</tr>
<tr>
<td width="33%" valign="top">
<img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/workflow.svg" width="44" height="44" alt=""><br>
<b>Agents with agents</b><br>
Let Claude Code give work to Codex, or the other way round. The answers come back by themselves.
</td>
<td width="33%" valign="top">
<img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/key.svg" width="44" height="44" alt=""><br>
<b>Encrypted end to end</b><br>
What your devices say to each other is for them only. The gateway cannot read along, and you can run your own.
</td>
<td width="33%" valign="top">
<img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/cards.svg" width="44" height="44" alt=""><br>
<b>On the Home Screen</b><br>
No app store: add the page to your phone. It notifies you when an agent waits for you or is done.
</td>
</tr>
</table>

### Leave the desk, take the computer along

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/phones-dark.webp">
    <img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/phones-light.webp" width="100%" alt="Four phones: the chats of all computers, the web page an agent builds, a Linux desktop with a trackpad under it, and an iPhone simulator">
  </picture>
</p>

The phone has all that the computer has: the same chats and the same tabs, as you left them. Answer an agent, look at its page, or move the pointer on your Mac at home.

### Some answers need more than text

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/apps-dark.webp">
    <img src="https://raw.githubusercontent.com/Veynode/veynode/main/.github/readme/apps-light.webp" width="100%" alt="MCP Apps in Veynode: sheet music, a business plan, a shader of the sea, and on a phone a lighthouse in 3D">
  </picture>
</p>

[MCP Apps](https://github.com/modelcontextprotocol/ext-apps) are an open standard, so they come from many makers. Three of ours, each in its own repository: [iOS simulator](https://github.com/Veynode/ios-simulator-mcp-app), [Android](https://github.com/Veynode/android-simulator-mcp-app) and [UTM virtual machines](https://github.com/Veynode/utm-mcp).

## What agents can do in it

An agent in Veynode sees the tabs beside its chat and can use them. You see where it presses, and it asks you before what matters. Nothing has to be set up:

| Say | What it uses |
| --- | --- |
| "Build the page, try it, and show me how it looks" | `open_page` `use_page` `read_console` `screenshot_page` |
| "Why is this request so slow?" | `agent_browser`: network, performance, React |
| "The dev server says something odd, have a look" | `read_terminal` |
| "Let Codex review this while you go on" | `start_chat` `send_to_chat` |
| "Change that setting in the app on my Mac mini" | `computer_list` `computer_look` `computer_click` |
| "Deploy it", and it needs a token | `ask_secret`: you type it into a card, and the agent never sees it |
| "Go on with the tests at 9" | `send_later` |
| "Write me an App that shows our build times" | `add_server`: an MCP server, for all agents on this computer |
| "Archive the old chats" | `list_chats` `archive_chats` |

More agents come from the public registry of [ACP](https://agentclientprotocol.com), in the Marketplace. One that is not there needs a small bridge, which an agent can write and add with `add_agent`.

## From anywhere, and with more computers

Make an account at [app.veynode.com](https://app.veynode.com). It shows a line to paste on each of your computers, which installs Veynode there if need be and puts the computer into your account. By hand that is

```bash
vn login vn_…   # with a login code from the web app
vn login        # opens a page in the browser, where you sign in and add it
vn login --host-only   # as above, only to be controlled: it can use none of your other devices
```

For your phone, press Set up beside Your phone in the list on the computer, or the phone in Settings, Account. Scan the code with its camera, and press Let in on the computer: there is nothing to type on the phone.

From then on every browser that you sign in there reaches all of your computers, and they reach one another.

```mermaid
flowchart LR
  phone["Your phone"] <--> gateway
  browser["Any browser"] <--> gateway
  gateway{{"Gateway, ours or yours<br/>cannot read what they say"}}
  gateway <--> mac["Mac<br/>Claude Code, Codex"]
  gateway <--> linux["Linux box<br/>OpenCode"]
```

What they say to each other is encrypted from end to end, with keys that only your password or a passkey opens: the gateway between them can neither read along nor let another device in. It sees when they talk and roughly how much, never what. So keep the recovery code that comes with the account. `vn logout` takes a computer out again.

### A gateway of your own

The gateway has the accounts, the list of your devices and the relay between them. Instead of the one at veynode.com you can run your own, on any computer that the others reach:

```bash
vn start --gateway --gateway-url https://gateway.example.com
```

<details>
<summary><b>HTTPS, sign-ups, and running it in a container</b></summary>
<br>

It listens on 127.0.0.1:11480, for something that brings the https, such as Caddy (`reverse_proxy 127.0.0.1:11480`) or a tunnel: without https a browser gives a page no keys. Open the address in a browser and make your account there. Your computers join with the line it shows, or with `vn login --server https://gateway.example.com`.

Set `VEYNODE_ACCOUNT_OPEN_SIGNUP=0` for that command, and only the first account can be made. It sends no mail: the link to a new password is in `vn logs`. `vn start --no-gateway` ends it. A gateway also brings the web app that you type your password into, so use only one whose owner you trust.

In a container, with a proxy on the host:

```bash
docker run -d --name veynode -p 127.0.0.1:11480:11480 -v veynode:/root/.veynode \
  -e VEYNODE_ACCOUNT_HOST=0.0.0.0 -e VEYNODE_ACCOUNT_TRUST_PROXY=1 \
  node:24-slim npx -y @veynode/cli start --foreground --gateway --gateway-url https://gateway.example.com
```

`VEYNODE_ACCOUNT_TRUST_PROXY=1` believes the proxy who asks (`X-Forwarded-For`), so only a proxy may reach the port. Its data is in `/root/.veynode/node/gateway`, and what it says in `docker logs`.

</details>

## Commands

| Command | What it does |
| --- | --- |
| `vn` | Starts Veynode and prints its address |
| `vn open` | Opens its page in the browser |
| `vn desktop` | Opens it in a window of its own, and asks whether to add it to your apps |
| `vn status` | Says whether it runs, its address and account. `--json` for programs |
| `vn logs -f` | Follows what it writes |
| `vn login`, `vn logout` | Puts this computer into your account, or takes it out |
| `vn stop`, `vn restart` | The terminals you have open in it go on, and with `vn restart` the agents at work too |
| `vn uninstall` | Ends it for good, and says what else there is to delete |

<details>
<summary><b>For scripts and agents</b></summary>
<br>

- They end with `0` when it is done, `1` when that failed, `2` when the command is wrong, and `3` when `vn status` finds that Veynode does not run.
- `vn status --json` has `running`, `version`, `page`, `account`, `gateway`, `data`, `log` and `startsByItself`. The account has the person's mail address in it.
- `-y` answers the questions of `vn login`, `vn logout` and `vn uninstall`, and `vn login --no-open` only prints the page instead of opening it.
- `VEYNODE_NO_START=1` has the install script only install it, such as in an image: `curl … | VEYNODE_NO_START=1 sh`.
- `vn start --foreground` stays in the terminal, for containers and service managers.
- A short text about all of it: [veynode.com/llms.txt](https://veynode.com/llms.txt).

</details>

## Good to know

<details>
<summary><b>What it changes on your computer</b></summary>
<br>

Veynode changes no settings of Claude Code, Codex or another agent, and adds no hooks or skills to them: an agent that you start elsewhere knows nothing of it. An agent in Veynode tells it what it does over a connection of their own. The settings of an agent are its own, so one that you ask to change them can.

What Veynode keeps is in `~/.veynode`, with your chats in `~/.veynode/node`. Besides, there is the program, where npm or the script put it, and what starts it when you log in: a file in `~/Library/LaunchAgents`, or a user unit of systemd. `VEYNODE_HOME` names another place than `~/.veynode`, and Veynode does not start by itself then.

</details>

<details>
<summary><b>Updates</b></summary>
<br>

Veynode keeps itself at the newest version, while nobody uses it. You can turn that off for each computer in Settings. By hand, install it again and then run `vn restart`.

</details>

<details>
<summary><b>Claude Code and its SDK</b></summary>
<br>

Claude Code also needs Anthropic's Claude Agent SDK here, which is not ours to pass on. The first time you use Claude Code in Veynode, it gets the SDK from npm (1.7 MB) and keeps it in `~/.veynode/claude-agent-sdk`; Anthropic's terms apply to it. `VEYNODE_REGISTRY` names a mirror of npm, for this and for the install script.

</details>

<details>
<summary><b>The window of its own, and web pages in tabs</b></summary>
<br>

The first time, `vn desktop` gets Electron (121 MB, 271 MB on the disk), which also shows web pages in a tab beside a chat, such as what the agent is building. In a browser those tabs can use Chrome, Edge, Brave or Chromium instead, where one is installed: Settings, Browser.

</details>

<details>
<summary><b>The screen of a Linux computer</b></summary>
<br>

It needs X11 and one more program: run `npm install -g screen-relay@0.2.0 && screen-relay install` there.

</details>

<details>
<summary><b>Notifications</b></summary>
<br>

Settings, Notifications has a device tell you when an agent waits for you or is done, also while Veynode is closed there. On an iPhone or iPad, add Veynode to the Home Screen first: [step by step](https://veynode.com/web-app#add).

</details>

## Working on it

```bash
bun install
bun run dev:web   # the web app only, http://127.0.0.1:5330
bun run dev       # the web app and node together: start here to work with an agent
bun run check     # everything, in seconds
```

The repository is made for agents too: [AGENTS.md](AGENTS.md) says in one page what the layers are and where a change goes, and `bun run check` holds the code to it ([scripts/check-deps.ts](scripts/check-deps.ts)), with errors that say what to do instead. Open the folder in Claude Code or Codex, and it knows its way. [RELEASES.md](RELEASES.md) is how a version gets to people.

## Licence

[AGPL-3.0-only](LICENSE): use it, change it and pass it on, and give your changes under the same licence, also to those who only use them over a network. The name and the logo are not part of it ([NOTICE](NOTICE)), and what others made in the pictures is in [their credits](.github/readme/CREDITS.txt). A pull request comes under the [contributor licence agreement](CLA.md).
