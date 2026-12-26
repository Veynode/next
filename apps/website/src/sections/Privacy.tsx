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
  [
    "Microsoft Store, instead of npm, if you have Veynode from there",
    "Every four hours, whether there is a newer Veynode. Windows asks for it",
    "what Microsoft’s own privacy statement says",
  ],
  [
    "registry.npmjs.org, once more",
    "When Claude Code is first started, and after some updates, for the part by Anthropic that connects it",
    "your IP address and which package",
  ],
  ["cdn.agentclientprotocol.com", "When you look at the agents there are to install", "your IP address"],
  ["veynode.com", "When you, or an agent for you, look at the Apps there are to install", "your IP address"],
  [
    "The website of an MCP server that you added by its address",
    "When you look at your servers, for its logo",
    "your IP address",
  ],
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

/** Who answers for it. */
const OPERATOR = "Jayden X";
const COUNTRY = "Australia";

const mail = (to: string) => <a href={`mailto:${to}@veynode.com`}>{to}@veynode.com</a>;

/** Why it may be kept, as the GDPR asks, and for how long. */
const KEPT: [what: string, why: string, until: string][] = [
  [
    "Your email address, the proof of your password and the locked copies of your account’s key",
    "To give you the account you asked for (contract, Article 6(1)(b) GDPR)",
    "Until you delete the account",
  ],
  [
    "Your sign-ins, with the IP address and the kind of browser",
    "To keep you signed in (contract), and others out of your account (legitimate interest, Article 6(1)(f))",
    "A sign-in is no longer good after 30 days without use. Its record goes when you sign out or delete the account, if not before",
  ],
  [
    "The list of your devices, with their names encrypted, and your passkeys",
    "To let your devices find each other (contract)",
    "Until you remove them or delete the account: then they normally go within minutes. If you delete it in the previous Veynode, a daily check clears them, once no device has connected for 31 days",
  ],
  [
    "How often an IP address tried to sign in, and that a mail was sent, with the address only as a hash",
    "To stop guessing and floods of mail (legitimate interest)",
    "Only for the limits: these are cleared by themselves as new ones come in",
  ],
  [
    "How often a wrong password was typed for an email address, and how often an IP address asked for a mail, both addresses only as a hash",
    "To stop guessing from many places at once, and floods of mail (legitimate interest)",
    "It counts for an hour for passwords and for a day for mails, and is then cleared as new ones come in",
  ],
  [
    "The log of the gateway: sign-ins, changes to an account and its devices, and what was refused, with the IP address and not your email address, and errors",
    "To notice when somebody tries to get into an account, and to find out what went wrong (legitimate interest)",
    "7 days at most",
  ],
  [
    "Visits to this website, counted without cookies",
    "To see which pages help (legitimate interest)",
    "As long as Cloudflare Web Analytics keeps them. We get counts, not who you are",
  ],
  [
    "What you write to us by mail",
    "To answer you (legitimate interest)",
    "Until it is settled, and for as long as the law may ask for it",
  ],
];

const RIGHTS = [
  "Get a copy of what we have about you, also in a form that another service can read",
  "Have it corrected or deleted",
  "Have us stop using it for a time, or object where we name a legitimate interest",
  "Complain to the data protection authority where you live or work",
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

      <h2>From the Microsoft Store</h2>
      <p>
        Microsoft handles the download and the updates, under its own{" "}
        <a href="https://www.microsoft.com/privacy/privacystatement">privacy statement</a>. It shows us how often
        Veynode was installed and used, and in which countries, as totals. If you let Windows send diagnostic data, it
        may also show us how Veynode crashed. Neither says who you are. A review that you write there is public, with
        the name you gave Microsoft.
      </p>
      <p>
        If you uninstall Veynode in Windows, your chats and settings stay in the folder <code>.veynode</code> of your
        user folder, in case you come back. Delete that folder to be rid of them. Your account, if you made one, stays
        until you delete it in Settings.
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
        You can delete your account in Settings, with your password and a link that we then mail you. That signs out all
        your devices and deletes the account. The chats stay on your computers. Backups of the database are written over
        within 30 days.
      </p>
      <p>
        You need an email address and a password for an account, and no account to use Veynode on one computer. Nothing
        about you is decided by a machine alone.
      </p>

      <h2>Why we keep it, and how long</h2>
      <dl>
        {KEPT.map(([what, why, until]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{why}</dd>
            <dd className="soft">{until}</dd>
          </div>
        ))}
      </dl>

      <h2>Who is responsible</h2>
      <p>
        Veynode is run by {OPERATOR}, a private person in {COUNTRY}, who is the controller of this data. For anything
        about it, write to {mail("privacy")}. If you run a gateway of your own, you are responsible for what it keeps,
        and none of it reaches us.
      </p>

      <h2>Where it goes</h2>
      <p>
        Cloudflare runs the gateway, the mail and the website for us, under its{" "}
        <a href="https://www.cloudflare.com/cloudflare-customer-dpa/">data processing addendum</a>. It works all over
        the world, also in the United States. For data from the EU it relies on the EU–U.S. Data Privacy Framework and
        on the standard contractual clauses of the European Commission. We look after the service from {COUNTRY},
        outside the EU. Nobody else gets the data, unless a law forces us to hand it over.
      </p>

      <h2>Your rights</h2>
      <p>If the GDPR or a law like it protects you, you can:</p>
      {list(RIGHTS)}
      <p>
        Write to {mail("privacy")}, best from the address of your account, so that we know it is you. You get an answer
        within a month, and it costs nothing.
      </p>

      <h2>This website</h2>
      <p>
        veynode.com counts visits with Cloudflare Web Analytics: which page, from which site, with what kind of browser,
        and how fast it was. It sets no cookies. The app at app.veynode.com does not let that script run.
      </p>

      <h2>If this changes</h2>
      <p>
        If we ever want to know how Veynode is used, it will be off until you turn it on, and you will see what is sent
        before it is. This page will say so first. You need not take our word for any of it:{" "}
        <a href={GITHUB}>the code is open</a>, and if you find something that is not as it says here, write to{" "}
        {mail("privacy")}. A hole in the security goes to {mail("security")}, not into a public issue.
      </p>
      <p className="soft">Last changed on 26 December 2026.</p>
    </main>
  );
}
