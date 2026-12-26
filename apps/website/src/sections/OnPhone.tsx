import { APP } from "../links";
import { PhonePicture } from "../parts/PhonePicture";
import { type Row, Ways } from "../parts/Ways";

const REMOTE_CONTROL = "https://code.claude.com/docs/en/remote-control";
const CLOUD = "https://code.claude.com/docs/en/claude-code-on-the-web";
const CODEX = "https://developers.openai.com/codex/remote-connections";

const ROWS: Row[] = [
  ["What you see", "Chats, with web pages, Git, terminals and files beside them", "The chat", "A terminal"],
  ["Agents", "Claude Code, Codex, OpenCode and more, in one list", "Claude Code", "Any that runs in a terminal"],
  ["Several computers", "All in one list", "Each session has its computer's name", "One connection for each"],
  [
    "What you need",
    "Veynode on the computer, and a free account",
    ["A Pro, Max, Ultra, Team or Enterprise plan, not an API key", `${REMOTE_CONTROL}#requirements`],
    "An SSH server, an app for SSH, and a way through your network, such as Tailscale",
  ],
  [
    "When you close the terminal",
    "The agents go on",
    ["The session goes offline until you bring it back", `${REMOTE_CONTROL}#limitations`],
    "They go on inside tmux",
  ],
  ["It tells you when it waits", "Yes", ["Yes", `${REMOTE_CONTROL}#mobile-push-notifications`], "Not by itself"],
  ["The computer's whole screen", ["Yes", "/remote-desktop"], "No", "No"],
  ["On the phone", "Web app on the Home Screen", "The Claude app, or a browser", "An app for SSH"],
];

/** What it says of Remote Control and of Codex is from their docs: read them again before it changes. */
export function OnPhone() {
  return (
    <main className="wrap" id="topic">
      <h1>Use Claude Code from your phone</h1>
      <p className="lead">
        Claude Code goes on running on your computer, and the phone shows it. There are three good ways. With a Claude
        plan and one computer, take Anthropic's own Remote Control. If you like terminals, take SSH with tmux. If you
        have several agents or computers, or want to see what they built, take Veynode.
      </p>
      <p className="soft">
        We make Veynode. What we say about the others is from their docs, read on 25 December 2026.
      </p>

      <h2>The three ways</h2>
      <Ways
        label="Three ways to use Claude Code from a phone"
        names={["Veynode", "Remote Control", "SSH and tmux"]}
        rows={ROWS}
      />
      <p className="note">
        There is a fourth, if the work need not happen on your computer: <a href={CLOUD}>Claude Code on the web</a> runs
        in Anthropic's cloud, on a copy of your repository.
      </p>

      <h2>With Remote Control</h2>
      <ol>
        <li>
          In your project, run <code>claude remote-control</code>. In a session that is already open, type{" "}
          <code>/remote-control</code>.
        </li>
        <li>Press the space bar for a QR code, and scan it with your phone.</li>
        <li>
          Leave the computer on and that terminal open. <a href={REMOTE_CONTROL}>Anthropic's guide</a> has the rest.
        </li>
      </ol>

      <h2>With Veynode</h2>
      <div className="beside">
        <div>
          <ol>
            <li>
              On the phone or the computer, make an account at <a href={APP}>veynode.com/next</a>. It is free.
            </li>
            <li>
              It shows a line for your computer. Paste it into a terminal there, or into PowerShell on Windows. It
              installs Veynode and puts the computer into your account. <a href="/install">Never used a terminal?</a>
            </li>
            <li>
              On the phone, open the same address and sign in. Share, then Add to Home Screen, gives it an icon and the
              whole screen. <a href="/web-app#add">Each step</a>.
            </li>
            <li>
              In Settings, Notifications, switch them on. Now the phone tells you when an agent waits for you or is
              done. On an iPhone that needs the icon from step 3.
            </li>
            <li>Press New, choose the computer, the folder and Claude Code, and say what you want.</li>
          </ol>{" "}
          <p>
            Claude Code stays the one that you installed, with the sign-in it has on that computer. Your code stays
            there too, and what your devices say to each other <a href="/privacy">is encrypted from end to end</a>.
          </p>
        </div>
        <PhonePicture shows="publish" says="Claude Code asks before it runs a command, and you answer from the phone" />
      </div>

      <h2>What you can do from the phone</h2>
      <div className="shots">
        <PhonePicture shows="home" says="See the chats of all your computers, and which of them needs you" />
        <PhonePicture shows="web" says="Open the page the agent is building, from localhost on the computer" />
        <PhonePicture shows="git" says="Read what it changed before you commit" />
      </div>

      <h2>What does not work, or not well</h2>
      <ul>
        <li>
          The computer has to be on. It does not go to sleep by itself while an agent works, but a closed laptop does.
        </li>
        <li>Veynode has no app in the App Store or on Google Play. It is a web app.</li>
        <li>It is in beta. Expect bugs, and changes from week to week.</li>
        <li>
          Long code is still easier to read on a large screen. A phone is best for answers, checks and small
          corrections.
        </li>
      </ul>

      <h2>Questions</h2>
      <details open>
        <summary>Does this work with Codex too?</summary>
        <p>
          Yes. In Veynode, Codex stands in the same list, and the steps are the same. OpenAI has{" "}
          <a href={CODEX}>a way of its own</a> as well: the ChatGPT app on the phone reaches Codex in the ChatGPT app on
          a Mac or a Windows computer.
        </p>
      </details>
      <details>
        <summary>How do I know that Claude Code waits for my approval?</summary>
        <p>
          Let the phone tell you. In Veynode, switch on Settings, Notifications: a press on the message leads to the
          question, and you answer it there, also for Codex and the other agents. Remote Control can{" "}
          <a href={`${REMOTE_CONTROL}#mobile-push-notifications`}>send notifications</a> through the Claude app.
        </p>
      </details>
      <details>
        <summary>Can I see the web page it is building?</summary>
        <p>
          Yes, beside the chat, straight from <code>localhost</code> on the computer. There are other ways too:{" "}
          <a href="/localhost-on-phone">five of them compared</a>.
        </p>
      </details>
      <details>
        <summary>Can I go on with a session that I began in the terminal?</summary>
        <p>
          Yes, in Veynode: press New, then Continue an earlier chat, and choose one that Claude Code keeps on that
          computer. End it in the terminal first, so that two do not write in it at once.
        </p>
      </details>
      <details>
        <summary>Can I use it on Windows and Linux?</summary>
        <p>Yes. Veynode runs on Windows 11, on Linux, and on Macs with Apple silicon.</p>
      </details>
      <details>
        <summary>Do I have to open a port or set up a VPN?</summary>
        <p>
          Not with Veynode. Your devices meet through a gateway, which passes on what it cannot read. You can use ours,
          or <a href="/self-hosting">run your own</a>.
        </p>
      </details>
      <details>
        <summary>What if I have more than one computer?</summary>
        <p>
          They stand in one list, with the chats of all of them. <a href="/several-computers">How to set that up</a>.
        </p>
      </details>
      <details>
        <summary>Can I also use the rest of the computer?</summary>
        <p>
          Yes, its whole screen, with a trackpad on the phone. <a href="/remote-desktop">How that works</a>.
        </p>
      </details>
    </main>
  );
}
