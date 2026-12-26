import { APP } from "../links";
import { Command } from "../parts/Command";
import { PhonePicture } from "../parts/PhonePicture";

/** As the app says it: features/desktop/GuideDialog.tsx of apps/web. */
const HANDS: [does: string, how: string][] = [
  ["Move the pointer", "One finger on the trackpad. A fast one goes further"],
  ["Click", "Tap the picture right where you want it, or the trackpad to click at the pointer"],
  ["Right click", "Tap with two fingers"],
  ["Scroll", "Two fingers, or hold the ball and push it"],
  ["Drag", "Tap and move at once"],
  ["Zoom into the picture", "Pinch"],
  ["All windows, or another space, on a Mac", "Three fingers up, or to the side"],
];

const CHROME = "https://support.google.com/chrome/answer/1649523";

export function RemoteDesktop() {
  return (
    <main className="wrap" id="topic">
      <h1>Your computer's screen, on your phone</h1>
      <p className="lead">
        With Veynode you control the whole desktop of your Mac, Windows or Linux computer from the browser of an iPhone
        or Android phone, and Claude Code, Codex and other coding agents on it from the same page. It is free and open
        source, and there is nothing to install on the phone. It is made for the moment when an agent works at home and
        you have to look, press or type something there yourself.
      </p>

      <div className="beside">
        <div>
          <h2>How it works on a phone</h2>
          <p>
            The screen is on top and a trackpad is under it, so your finger never covers what you want to press. Under
            that are the keys a phone does not have, such as Esc, Ctrl and the arrows.
          </p>
          <dl>
            {HANDS.map(([does, how]) => (
              <div key={does}>
                <dt>{does}</dt>
                <dd>{how}</dd>
              </div>
            ))}
          </dl>
          <p className="soft">
            On another computer it is simpler: your mouse and your keyboard work there, also in full screen.
          </p>
        </div>
        <PhonePicture shows="desk" says="A Linux desktop on a phone, with the trackpad under it" />
      </div>

      <h2>Set it up</h2>
      <ol>
        <li>
          Make an account at <a href={APP}>app.veynode.com</a>, and paste the line it shows into a terminal on the
          computer. <a href="/install">Step by step, for all three systems</a>.
        </li>
        <li>
          Do this once while you still sit at it:
          <ul>
            <li>
              <b>Mac:</b> in Veynode, open Settings, Computer use, and allow Accessibility and Screen Recording. macOS
              asks for both.
            </li>
            <li>
              <b>Windows:</b> nothing more.
            </li>
            <li>
              <b>Linux:</b> it needs a desktop with X11 and one more program:
              <Command text="npm install -g screen-relay && screen-relay install" />
            </li>
          </ul>
        </li>
        <li>Open app.veynode.com on the phone, sign in, and press the picture of the computer.</li>
      </ol>

      <h2>With an agent at work</h2>
      <p>
        A screen alone tells you nothing until you look. In Veynode it stands beside the chats of your agents. When
        Claude Code or Codex needs something that only you can do, such as a sign-in, your phone tells you and leads you
        to the right place. The agents can use the apps on that screen too, if you let them, and you can watch them do
        it. <a href="/claude-code-on-phone">Claude Code on a phone, step by step</a>.
      </p>

      <h2>What does not work</h2>
      <ul>
        <li>After a restart, somebody has to log in at the computer first. The login screen itself is not shown.</li>
        <li>On Windows, the question for an administrator is not shown either.</li>
        <li>
          On Linux, Wayland does not work, and neither does a server without a desktop. Its terminals and agents do.
        </li>
        <li>Your microphone reaches Linux computers only.</li>
        <li>There is no sending of files by dropping them on the screen.</li>
        <li>Windows is the newest of the systems that Veynode runs on.</li>
      </ul>

      <h2>When something else is better</h2>
      <p>
        If you want only a screen and no agents, take a program made for that alone. They are far older and better
        tried: <a href={CHROME}>Chrome Remote Desktop</a> is free too, and Windows Pro has its own. For helping somebody
        else with their computer, Veynode is the wrong tool: all computers in an account belong to one person.
      </p>

      <h2>Questions</h2>
      <details open>
        <summary>Is it safe?</summary>
        <p>
          The picture and what you type are encrypted between your devices, and the gateway between them cannot read
          them. Only devices in your account get in. <a href="/privacy">What we can see, and what not</a>.
        </p>
      </details>
      <details>
        <summary>Do I have to open a port or set up a VPN?</summary>
        <p>
          No. Your devices meet through our gateway, or <a href="/self-hosting">one that you run yourself</a>.
        </p>
      </details>
      <details>
        <summary>What if the computer is locked, or asleep?</summary>
        <p>
          A locked Mac can be unlocked from the phone. A computer that sleeps cannot be reached: turn that off in its
          settings if you want to get to it at any time. While an agent works it stays awake by itself.
        </p>
      </details>
    </main>
  );
}
