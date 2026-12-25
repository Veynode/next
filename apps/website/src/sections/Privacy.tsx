import { GITHUB } from "../links";
import { Sticker, type StickerName } from "../parts/Sticker";

const SHORT: [StickerName, title: string, text: string][] = [
  ["terminal", "No usage data", "The program has no analytics, no crash reports and no ID that counts you."],
  ["laptop", "Your work stays with you", "Chats, code and sign-ins are on your computers, not on ours."],
  ["key", "We cannot read along", "What your devices say to each other is encrypted from end to end."],
];

/** Every address that the program asks without being told to for that very thing. */
const ASKS: [who: string, when: string, sees: string][] = [
  [
    "registry.npmjs.org",
    "Every four hours, whether there is a newer Veynode, also when it does not update by itself",
    "your IP address and which package",
  ],
  ["cdn.agentclientprotocol.com", "When you look at the agents there are to install", "your IP address"],
  [
    "Your gateway: veynode.com or your own",
    "Only when the computer is in an account",
    "what is listed under “With an account”",
  ],
  [
    "The push service of your browser, by Apple, Google, Mozilla or Microsoft",
    "Only when you turned notifications on",
    "that there is one, and when. The text is encrypted for your browser",
  ],
];

const SEES = [
  "Your email address, and a proof of your password, never the password itself",
  "Where you sign in from: the IP address and the kind of browser",
  "Which devices are in the account, but not what they are called",
  "What your passkeys are called",
  "When a device connects, and how much it sends",
];
const NEVER = [
  "Your chats, your code, your files and your screens",
  "What you type into a terminal",
  "The names of your computers and phones",
  "The keys that open all this",
];

const list = (all: string[]) => (
  <ul>
    {all.map((one) => (
      <li key={one}>{one}</li>
    ))}
  </ul>
);

export function Privacy() {
  return (
    <main className="wrap" id="privacy">
      <h1>Privacy</h1>
      <p className="lead">
        Veynode collects nothing about how you use it. Here is what it does send, to whom, and what we can see when you
        make an account.
      </p>
      <ul className="short">
        {SHORT.map(([sticker, title, text]) => (
          <li key={title}>
            <Sticker name={sticker} />
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ul>

      <h2>On your computer</h2>
      <p>
        You can use Veynode on one computer without an account. What it keeps is in <code>~/.veynode</code>, and the
        browser you use it in keeps a copy of recent chats, so that they open at once.
      </p>
      <p>These are the addresses that the program asks by itself:</p>
      <dl>
        {ASKS.map(([who, when, sees]) => (
          <div key={who}>
            <dt>{who}</dt>
            <dd>{when}</dd>
            <dd className="soft">It sees: {sees}</dd>
          </div>
        ))}
      </dl>
      <p>
        When you install an agent, an App or the window of <code>vn desktop</code>, it comes from whoever makes it, such
        as npm or GitHub. A web page in a tab talks to its own site, as in any browser.
      </p>

      <h2>Your agents</h2>
      <p>
        Claude Code, Codex and the others are programs of their own. They send what you ask to the company behind them,
        and may collect usage data under its terms. Veynode does not change that, and does not see it. The same holds
        for MCP servers and Apps that you add.
      </p>

      <h2>With an account</h2>
      <p>
        An account lets your devices find each other, through our gateway at veynode.com. This is what we can see there,
        and what we cannot.
      </p>
      <div className="sees">
        <div>
          <h3>We can see</h3>
          {list(SEES)}
        </div>
        <div>
          <h3>We cannot see</h3>
          {list(NEVER)}
        </div>
      </div>
      <p>
        The gateway, its database and its mail run at Cloudflare, which also keeps technical logs for us. We use all
        this to run the service and to keep others out of your account, and we do not sell it or show you ads.
      </p>
      <p>
        One thing to know about any app in a browser: whoever serves the page could change it. If you would rather not
        trust us with that, <a href="/self-hosting">run a gateway of your own</a>. Then none of this reaches us.
      </p>
      <p>
        You can delete your account in Settings, with your password. That signs out all your devices and deletes the
        account. The chats stay on your computers.
      </p>

      <h2>This website</h2>
      <p>
        veynode.com counts visits with Cloudflare Web Analytics: which page, from which site, with what kind of browser,
        and how fast it was. It sets no cookies. The app at veynode.com/next does not let that script run.
      </p>

      <h2>If this changes</h2>
      <p>
        If we ever want to know how Veynode is used, it will be off until you turn it on, and you will see what is sent
        before it is. This page will say so first. You need not take our word for any of it:{" "}
        <a href={GITHUB}>the code is open</a>, and if you find something that is not as it says here,{" "}
        <a href={`${GITHUB}/issues`}>tell us</a>.
      </p>
      <p className="soft">Last changed on 25 December 2026.</p>
    </main>
  );
}
