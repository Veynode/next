import { Sticker, type StickerName } from "../parts/Sticker";

const PAGES: { href: string; sticker: StickerName; title: string; text: string }[] = [
  {
    href: "/web-app",
    sticker: "tabs",
    title: "An app without the app store",
    text: "Add it to the Home Screen or the Dock. It opens at once and can call you.",
  },
  {
    href: "/mcp-apps",
    sticker: "cards",
    title: "Answers you can use",
    text: "MCP Apps bring 3D scenes, sheet music and simulators into a tab.",
  },
  {
    href: "/self-hosting",
    sticker: "server",
    title: "Host all of it yourself",
    text: "Your own gateway with one command. Encrypted from end to end either way.",
  },
  {
    href: "/web-app#light",
    sticker: "config",
    title: "87 MB in the background",
    text: "No browser packed into it, and no changed settings in your agents.",
  },
  {
    href: "/compare",
    sticker: "table",
    title: "Next to Orca and T3 Code",
    text: "Where they differ, with sources, and when to take which.",
  },
  {
    href: "/privacy",
    sticker: "lock",
    title: "No usage data",
    text: "No analytics and no crash reports in the program. What we do see, in full.",
  },
];

/** What has a page of its own. */
export function Further() {
  return (
    <section className="wrap" id="further">
      <div className="head">
        <h2>And a page for everything else</h2>
      </div>
      <div className="further">
        {PAGES.map(({ href, sticker, title, text }) => (
          <a key={href} href={href}>
            <Sticker name={sticker} />
            <h3>{title}</h3>
            <p>{text}</p>
          </a>
        ))}
      </div>
    </section>
  );
}
