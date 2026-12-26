import type { ReactNode } from "react";

import { Command, NPM_LINE, POWERSHELL_LINE, SHELL_LINE } from "../parts/Command";
import { MacSearch, StartMenu, TerminalWindow } from "../parts/Screens";
import { Sticker } from "../parts/Sticker";

type StepProps = { title: string; children: ReactNode; shows: ReactNode };

const Step = ({ title, children, shows }: StepProps) => (
  <li>
    <div>
      <h3>{title}</h3>
      {children}
    </div>
    {shows}
  </li>
);

const Help = ({ asks, children }: { asks: string; children: ReactNode }) => (
  <details>
    <summary>{asks}</summary>
    {children}
  </details>
);

/** What install.ps1 and install.sh of apps/web/public print, and `start` of apps/node/src/main/background.ts. */
const runs = (vn: string) =>
  `\nVeynode runs in the background\n\n${vn} login    use it on your phone\n${vn} desktop  open it as an app\n${vn} stop     stop it\n\nhttp://127.0.0.1:11421/#key=…`;
const printed = (kind: string, more = "", vn = "vn") =>
  `Getting Veynode 0.2.0-beta.15 for ${kind}\nInstalled Veynode 0.2.0-beta.15\n${more}${runs(vn)}`;
/** What it says where the shell does not look into this folder yet, as on a new Mac. */
const byPath = (home: string) =>
  `To type only vn later, put this into your shell's profile: export PATH="${home}/.local/bin:$PATH"\n`;
const LONG = "~/.local/bin/vn";

const Windows = () => (
  <section id="windows" className="system" aria-label="Windows">
    <p className="needs">For Windows 11. You do not have to be an administrator.</p>
    <ol>
      <Step title="Open PowerShell" shows={<StartMenu />}>
        <p>
          It is a window for typing commands, and every Windows has it. Click the Start button with the{" "}
          <b>right mouse button</b>, then choose <b>Terminal</b>.
        </p>
        <p className="soft">
          Or press the Windows key, type <kbd>powershell</kbd> and press <kbd>Enter</kbd>.
        </p>
      </Step>
      <Step
        title="Paste this line"
        shows={<TerminalWindow system="windows" typed={POWERSHELL_LINE} printed={printed("win32-x64")} />}
      >
        <p>
          Press Copy, click into the window you opened, press <kbd>Ctrl</kbd> <kbd>V</kbd> and then <kbd>Enter</kbd>.
        </p>
        <Command text={POWERSHELL_LINE} />
        <p>Veynode then opens in your browser.</p>
        <p className="soft">
          You can close the window now. Veynode goes on in the background, and starts by itself when you log in.
        </p>
      </Step>
    </ol>
    <h2>If something is in the way</h2>
    <Help asks="It says that “irm” is not recognized">
      <p>
        Then the window is the older Command Prompt. In PowerShell the line you type in begins with <kbd>PS</kbd>. Type{" "}
        <kbd>powershell</kbd>, press <kbd>Enter</kbd>, and paste the line again.
      </p>
    </Help>
    <Help asks="It says that “vn” is not recognized">
      <p>Close the window, open a new one as in step 1, and type it there.</p>
    </Help>
    <Help asks="Windows Security blocks it">
      <p>
        That happens when the line is started from the small Run window (<kbd>Windows</kbd> <kbd>R</kbd>). Open
        PowerShell as in step 1, and paste it there.
      </p>
    </Help>
    <Help asks="It says that running scripts is disabled">
      <p>
        That comes after installing with npm, since PowerShell does not run what npm installs until you allow it. The
        line in step 2 does not need that, and you do not have to change any setting.
      </p>
    </Help>
    <Help asks="What does the line do?">
      <p>
        It reads <a href="https://veynode.com/next/install.ps1">a script from veynode.com</a> and runs it. The script
        gets Veynode from npm, compares its checksum, puts it into the folder <kbd>.veynode</kbd> of your account, and
        lets Windows find the command <kbd>vn</kbd>. Paste the line again to update.
      </p>
    </Help>
    <Help asks="How do I remove it?">
      <p>
        Type <kbd>vn uninstall</kbd>. It ends Veynode, and says how to remove the rest. Your chats stay, unless you type{" "}
        <kbd>vn uninstall --erase</kbd>.
      </p>
    </Help>
  </section>
);

const Mac = () => (
  <section id="mac" className="system" aria-label="Mac">
    <p className="needs">For macOS 13 or later, on a Mac with Apple silicon (M1 or newer).</p>
    <ol>
      <Step title="Open Terminal" shows={<MacSearch />}>
        <p>
          It is an app for typing commands, and every Mac has it. Press <kbd>⌘</kbd> <kbd>Space</kbd>, type{" "}
          <kbd>terminal</kbd> and press <kbd>Return</kbd>.
        </p>
      </Step>
      <Step
        title="Paste this line"
        shows={
          <TerminalWindow
            system="mac"
            typed={SHELL_LINE}
            printed={printed("darwin-arm64", byPath("/Users/mara"), LONG)}
          />
        }
      >
        <p>
          Press Copy, click into the window, press <kbd>⌘</kbd> <kbd>V</kbd> and then <kbd>Return</kbd>.
        </p>
        <Command text={SHELL_LINE} />
        <p>Veynode then opens in your browser.</p>
        <p className="soft">
          You can close the window now. Veynode goes on in the background, and starts by itself when you log in.
        </p>
      </Step>
    </ol>
  </section>
);

const Linux = () => (
  <section id="linux" className="system" aria-label="Linux">
    <p className="needs">For x64 and arm64, with glibc: Ubuntu, Debian, Fedora, Arch and others like them.</p>
    <ol>
      <Step
        title="Paste this line into a terminal"
        shows={
          <TerminalWindow
            system="linux"
            typed={SHELL_LINE}
            printed={printed("linux-x64", byPath("/home/mara"), LONG)}
          />
        }
      >
        <Command text={SHELL_LINE} />
        <p className="soft">
          With Node.js you can also use <code>{NPM_LINE}</code>
        </p>
        <p>
          Open the address it prints in a browser on that computer. Veynode goes on in the background when you close the
          terminal.
        </p>
        <p className="soft">
          The short word <kbd>vn</kbd> works once <code>~/.local/bin</code> is in your <code>PATH</code>.
        </p>
      </Step>
    </ol>
    <p className="needs">
      <b>A server without a screen?</b> The same line shows a page to open on any device, which puts the server into
      your account. After that the terminal waits for you: type <kbd>y</kbd> and press <kbd>Enter</kbd>.
    </p>
  </section>
);

/** How to install it, for somebody who has never used a terminal. */
export function Guide() {
  return (
    <main className="wrap" id="install">
      <h1>Install Veynode</h1>
      <p className="lead">Paste one line, and it opens in your browser. You need not have used a terminal before.</p>
      <p className="soft">
        Adding a computer from the app? Follow the steps here, but copy the line from there: it has your code in it.
      </p>
      <nav className="systems" aria-label="Your system">
        <a href="#windows" data-system="windows">
          Windows
        </a>
        <a href="#mac" data-system="mac">
          Mac
        </a>
        <a href="#linux" data-system="linux">
          Linux
        </a>
      </nav>
      <Windows />
      <Mac />
      <Linux />
      <section className="then">
        <h2>Then</h2>
        <div>
          <Sticker name="cards" />
          <h3>Choose an agent</h3>
          <p>
            Claude Code or Codex are offered by themselves if you have them. If not, install one from the app, and sign
            in with your own account.
          </p>
        </div>
        <div>
          <Sticker name="laptop" />
          <h3>Bring your phone</h3>
          <p>
            Press <b>Set up</b> beside <b>Your phone</b> in the list, and sign in there or make an account. Scan the
            code with the phone, and press <b>Let in</b>. There is nothing to type on the phone.
          </p>
        </div>
      </section>
    </main>
  );
}
