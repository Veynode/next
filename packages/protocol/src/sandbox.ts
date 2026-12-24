/**
 * The page an App runs in. It has an origin of its own, and a policy in its header, where the App cannot take it
 * away. The App's HTML comes in by `postMessage`, so whoever serves this page never sees it.
 */

import { NO_ZOOM } from "./no-zoom";

/** The outside addresses an App declared (`_meta.ui.csp` of its resource). It reaches no others. */
export type AppCsp = {
  connectDomains?: string[] | undefined;
  resourceDomains?: string[] | undefined;
  frameDomains?: string[] | undefined;
  baseUriDomains?: string[] | undefined;
};

const PATH = "/app";

/** An origin and nothing else, so that a declared one cannot add to the policy. */
const DOMAIN = /^(https?|wss?):\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*(:(\d+|\*))?$/i;

const HEAD = `<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark">`;
const TAKE = `<script>
addEventListener("message", function take(event) {
  if (event.source !== parent || event.data?.method !== "ui/notifications/sandbox-resource-ready") return;
  removeEventListener("message", take);
  document.open();
  document.write(event.data.params.html);
  document.close();
  ${NO_ZOOM}
});
parent.postMessage({ jsonrpc: "2.0", method: "ui/notifications/sandbox-proxy-ready", params: {} }, "*");
</script>`;

/** The sandbox's address for an App with these declared domains. */
export function sandboxUrl(origin: string, csp: AppCsp = {}): string {
  const url = new URL(PATH, origin);
  url.searchParams.set("csp", JSON.stringify(csp));
  return url.href;
}

/** Answers a request for the sandbox; undefined for any other. `embedders`: the only pages that may show it. */
export function sandboxResponse(url: URL, embedders: string[]): Response | undefined {
  return url.pathname === PATH ? respond(url, `frame-ancestors ${embedders.join(" ")}`) : undefined;
}

/** Where a gateway has it, under its address. Its web app asks for it there. */
export const SHARED_SANDBOX = "/api/app";
/**
 * The same page on a host with pages of our own, for them to show it. `sandbox` takes that origin from it, also where
 * somebody opens it by itself: so the App has none, and no storage.
 */
export const sharedSandboxResponse = (url: URL): Response =>
  respond(url, "frame-ancestors 'self'; sandbox allow-scripts allow-forms");

function respond(url: URL, rules: string): Response {
  return new Response(HEAD + TAKE, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `${rulesOf(url)}; ${rules}`,
      // Only this page's origin, which says no more than that it is an App. OpenStreetMap gives nobody maps without one.
      "referrer-policy": "strict-origin",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
    },
  });
}

/**
 * The same page as a document to put into the frame itself, for a page that has no address of it: it is open on another
 * device than the one which serves the sandbox. The frame must not have `allow-same-origin`, which would
 * be the origin of the page around it. So the App has none, and no storage.
 */
export function sandboxDocument(url: string): string {
  return `${HEAD}<meta http-equiv="content-security-policy" content="${rulesOf(new URL(url))}">${TAKE}`;
}

const rulesOf = (url: URL) => policy(cspOf(url.searchParams.get("csp")));

function cspOf(text: string | null): AppCsp {
  try {
    const value: unknown = JSON.parse(text ?? "{}");
    return value !== null && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

/**
 * What the App has made itself. Common libraries need it: pdf.js starts its worker from a `blob:`, Three.js and Cesium
 * make functions out of text. It adds nothing to what an App may do, whose own scripts run anyway, and leads nowhere.
 */
const OWN = ["blob:", "data:"];

function policy(csp: AppCsp): string {
  const among = (domains: unknown) =>
    Array.isArray(domains) ? domains.filter((domain) => typeof domain === "string" && DOMAIN.test(domain)) : [];
  const resources = among(csp.resourceDomains);
  const rules: Record<string, string[]> = {
    "default-src": [],
    "script-src": ["'unsafe-inline'", "'unsafe-eval'", ...OWN, ...resources],
    "worker-src": [...OWN, ...resources],
    "style-src": ["'unsafe-inline'", ...OWN, ...resources],
    "img-src": [...OWN, ...resources],
    "font-src": [...OWN, ...resources],
    "media-src": [...OWN, ...resources],
    "connect-src": [...OWN, ...among(csp.connectDomains)],
    "frame-src": among(csp.frameDomains),
    "base-uri": among(csp.baseUriDomains),
    "form-action": [],
  };
  return Object.entries(rules)
    .map(([rule, from]) => `${rule} ${from.length > 0 ? from.join(" ") : "'none'"}`)
    .join("; ");
}
