import { APP, BEFORE, GITHUB, NPM, X, YOUTUBE } from "../links";
import { InstallCommand } from "../parts/Command";
import { Dots } from "../parts/Dots";
import { Sticker, type StickerName } from "../parts/Sticker";

const HERE: [href: string, name: string, StickerName][] = [
  ["#computers", "Your computers", "laptop"],
  ["#away", "On the phone", "monitor"],
  ["/mcp-apps", "Apps", "cards"],
  ["/self-hosting", "Self-hosting", "server"],
  ["/compare", "Compare", "table"],
];
const ELSEWHERE: typeof HERE = [
  [GITHUB, "GitHub", "git"],
  [NPM, "npm", "terminal"],
];

const links = (all: typeof HERE) =>
  all.map(([href, name, sticker]) => (
    <a key={href} href={href}>
      <span>{name}</span>
      <Sticker name={sticker} />
    </a>
  ));

export function End() {
  return (
    <div className="wrap" id="end">
      <Dots />
      <h2>Start with the computer in front of you</h2>
      <div className="act">
        <InstallCommand />
        <a className="btn" href={APP}>
          Open Veynode
        </a>
      </div>
      <p className="soft">
        <a href="/install">How to install it, step by step</a>
      </p>
      <nav className="dock" aria-label="More">
        {links(HERE)}
        <i />
        {links(ELSEWHERE)}
      </nav>
    </div>
  );
}

const COLUMNS: { title: string; links: [href: string, name: string][] }[] = [
  {
    title: "Veynode",
    links: [
      ["/install", "Install"],
      ["/web-app", "Web app"],
      ["/mcp-apps", "MCP Apps"],
      ["/self-hosting", "Self-hosting"],
    ],
  },
  {
    title: "Read",
    links: [
      ["/claude-code-on-phone", "Claude Code on a phone"],
      ["/localhost-on-phone", "localhost on a phone"],
      ["/several-computers", "Several computers"],
      ["/remote-desktop", "Remote desktop"],
      ["/compare", "Compare"],
      ["/privacy", "Privacy"],
    ],
  },
  {
    title: "Project",
    links: [
      [GITHUB, "GitHub"],
      [NPM, "npm"],
      [X, "X"],
      [YOUTUBE, "YouTube"],
      [BEFORE, "Previous Veynode"],
      ["/credits.txt", "Credits"],
    ],
  },
];

export function Footer() {
  return (
    <footer className="wrap">
      <div>
        <div>
          <a className="logo" href="/">
            <img src="/icon-192.png" alt="" width="28" height="28" loading="lazy" />
            Veynode
          </a>
          Free and open source, in beta.
        </div>
        {COLUMNS.map(({ title, links }) => (
          <div key={title}>
            <b>{title}</b>
            <ul>
              {links.map(([href, name]) => (
                <li key={href}>
                  <a href={href}>{name}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </footer>
  );
}
