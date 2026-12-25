import { APP } from "../links";
import { PhonePicture } from "../parts/PhonePicture";
import { type Row, Ways } from "../parts/Ways";

const CLAUDE_SSH = "https://code.claude.com/docs/en/desktop-ssh";
const CHATGPT = "https://learn.chatgpt.com/docs/remote-connections";

const ROWS: Row[] = [
  [
    "Agents",
    "Claude Code, Codex, OpenCode and more, in one list",
    ["Claude Code", CLAUDE_SSH],
    ["Codex", CHATGPT],
    "Any that runs in a terminal",
  ],
  [
    "Computers it reaches",
    "Mac (Apple silicon), Windows 11, Linux",
    ["Linux, macOS and Windows, over SSH", `${CLAUDE_SSH}#remote-machine-requirements`],
    ["Mac and Windows with the ChatGPT app, and SSH hosts", CHATGPT],
    "Any with an SSH server",
  ],
  [
    "What each of them needs",
    "Veynode, put into your account",
    ["An SSH server with SFTP, and about 1 GB", `${CLAUDE_SSH}#remote-machine-requirements`],
    ["The ChatGPT app, awake and signed in, or SSH", CHATGPT],
    "An SSH server and tmux",
  ],
  [
    "A way through your network",
    "Not needed: the devices meet through a gateway",
    "Yours to make, as for any SSH",
    ["Not needed between ChatGPT apps", CHATGPT],
    "Yours to make, such as Tailscale",
  ],
  ["Where you sit", "Any browser, also on a phone", "Claude Desktop", "The ChatGPT app, also on a phone", "A terminal"],
];

/** What it says of the others is from their docs: read them again before it changes. */
export function Several() {
  return (
    <main className="wrap" id="topic">
      <h1>Coding agents on several computers, in one place</h1>
      <p className="lead">
        A Mac on the desk, a Linux box under it, a Windows computer for one project: each has its own code, its own
        sign-ins and its own agents. With Veynode they stand in one list. You start Claude Code, Codex or another agent
        on any of them, and see all of their chats together, from any browser or your phone.
      </p>
      <p className="soft">
        We make Veynode. What we say about the others is from their docs, read on 26 December 2026.
      </p>

      <h2>Four ways to do it</h2>
      <Ways
        label="Four ways to run coding agents on several computers"
        names={["Veynode", "Claude Desktop over SSH", "ChatGPT app", "SSH and tmux"]}
        rows={ROWS}
      />
      <p className="note">
        If you use only Claude Code and already reach your machines with SSH, take{" "}
        <a href={CLAUDE_SSH}>Claude Desktop</a>. If you use only Codex, take <a href={CHATGPT}>the ChatGPT app</a>.
        Veynode is for several agents, for a mix of systems, or for when you also want the computers themselves.
      </p>

      <h2>Set it up</h2>
      <div className="beside">
        <div>
          <ol>
            <li>
              Make an account at <a href={APP}>veynode.com/next</a>. It is free, for any number of computers.
            </li>
            <li>
              It shows a line. Paste it into a terminal on the first computer, or into PowerShell on Windows.{" "}
              <a href="/install">Step by step, for all three systems</a>.
            </li>
            <li>Do the same on each of the others. A server without a desktop works too.</li>
            <li>Press New, choose the computer, the folder and the agent, and say what you want.</li>
          </ol>
          <p>
            Nothing moves to another place: the agents run where the code is, with the plans and sign-ins they have on
            that computer. What your devices say to each other <a href="/privacy">is encrypted from end to end</a>, and
            you can <a href="/self-hosting">host the gateway between them yourself</a>.
          </p>
        </div>
        <PhonePicture shows="home" says="The chats of three computers in one list, on a phone" />
      </div>

      <h2>What you have on each computer</h2>
      <ul>
        <li>
          <b>The tabs beside a chat:</b> terminals, Git, files and web pages from its <code>localhost</code>.
        </li>
        <li>
          <b>Its whole desktop,</b> to look at and to use, where it has one.{" "}
          <a href="/remote-desktop">How that works, and its limits</a>.
        </li>
        <li>
          <b>Its apps, for an agent on another one:</b> name the computer with an @ in the chat, and the agent can use
          the apps on its screen. It asks you first.
        </li>
      </ul>

      <h2>What it does not do</h2>
      <ul>
        <li>It does not copy your code from one computer to another. Git does that, as before.</li>
        <li>It does not share out work by itself: you say which computer a chat runs on.</li>
        <li>A computer has to be on and online for you to reach it.</li>
        <li>Macs with an Intel processor are not supported, and neither is Linux without glibc, such as Alpine.</li>
        <li>It is in beta. Expect bugs, and changes from week to week.</li>
      </ul>

      <h2>Questions</h2>
      <details open>
        <summary>Can Claude Code and Codex work on different computers at once?</summary>
        <p>Yes. Each chat has its computer and its agent, and they all go on at the same time.</p>
      </details>
      <details>
        <summary>Do I have to open a port or set up a VPN?</summary>
        <p>No. Each computer connects to the gateway by itself, and the gateway cannot read what it passes on.</p>
      </details>
      <details>
        <summary>Does it work with one computer only?</summary>
        <p>Yes, and then without an account, as long as you use it on that computer.</p>
      </details>
    </main>
  );
}
