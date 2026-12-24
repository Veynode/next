/** What Electron says by itself, as other browsers say it: without the names of the app and of Electron, or a full version. */
export const plainAgent = (agent: string): string =>
  agent.replace(/ (?:Electron|Veynode)\/\S+/g, "").replace(/(Chrome\/\d+)[\d.]+/, "$1.0.0.0");

/** With these Chromium makes up a brand, another one in each version, so that sites do not count on a list of them. */
const SIGNS = [" ", "(", ":", "-", ".", "/", ")", ";", "=", "?", "_"];
const VERSIONS = ["8", "99", "24"];

/**
 * What Chromium sends of itself with each request, and Electron does not, though its pages can read it
 * (`navigator.userAgentData`): the two have to be the same. `agent`: what the request has, which on a phone is another.
 */
export function wordsOf(agent: string, platform: string): Record<string, string> {
  const version = Number(/Chrome\/(\d+)/.exec(agent)?.[1]);
  if (!version) return {};
  const madeUp = `"Not${SIGNS[version % 11]}A${SIGNS[(version + 1) % 11]}Brand";v="${VERSIONS[version % 3]}"`;
  const brands = [madeUp, `"Chromium";v="${version}"`];
  if (version % 2 === 1) brands.reverse();
  const system = { darwin: "macOS", win32: "Windows" }[platform] ?? "Linux";
  return {
    "sec-ch-ua": brands.join(", "),
    "sec-ch-ua-mobile": / Mobile /.test(agent) ? "?1" : "?0",
    "sec-ch-ua-platform": `"${/Android/.test(agent) ? "Android" : system}"`,
  };
}
