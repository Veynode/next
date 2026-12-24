import { isOfSite } from "@veynode/protocol";

/** `domain`: with a dot before it when the hosts below it get it too. `httpOnly`: no script of the page can read it. */
export type Kept = { domain: string; httpOnly: boolean };

/**
 * The sites that may know who the person is, of those that were open in a tab. A sign-in says nowhere that it is one, but
 * nearly all of them are a cookie that no script can read. A site is as wide as what it keeps: `mail.example.com` and
 * `www.example.com` are one when they share that, and a browser lets nobody share more than is theirs.
 */
export function sitesWith(hosts: string[], cookies: Kept[]): string[] {
  const names = cookies.filter(({ httpOnly }) => httpOnly).map(({ domain }) => domain);
  const siteOf = (host: string) => {
    const theirs = names.filter((name) => (name.startsWith(".") ? isOfSite(host, name.slice(1)) : name === host));
    return theirs.map((name) => name.replace(/^\./, "")).sort((a, b) => a.length - b.length)[0];
  };
  const sites = new Set(hosts.map(siteOf).filter((site) => site !== undefined));
  return [...sites].filter((site) => ![...sites].some((other) => other !== site && isOfSite(site, other))).sort();
}
