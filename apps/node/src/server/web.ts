import { join } from "node:path";

/** One line, which the build has written: what a page of a gateway may load. */
const gatewayPolicy = async (folder: string) => (await Bun.file(join(folder, "gateway-policy")).text()).trim();

/**
 * The same here, but for the Apps, which have hosts of their own on a computer. So an App cannot lead its frame to
 * anywhere else, which would be a way out for what it knows. And nobody may frame the page, or a web page could have the
 * person press a button here that they do not see.
 */
const ownPolicy = async (folder: string) =>
  (await gatewayPolicy(folder)).replace(/frame-src [^;]*/, "frame-src http://*.localhost:*");

/**
 * The web app, for the browsers on this computer. `folder`: what `bun run --cwd apps/web build` made. Its 404.html is
 * the document of every address of the app, as in its service worker. A file that is not there is no address of it.
 */
export async function webApp(folder: string, pathname: string, policy?: string): Promise<Response> {
  const file = Bun.file(join(folder, /\.\w+$/.test(pathname) ? pathname : "404.html"));
  if (!(await file.exists())) return new Response("Not found", { status: 404 });
  return new Response(file, {
    headers: {
      // The name of an asset is its content. The rest is another one after an update.
      "cache-control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
      "content-security-policy": policy ?? (await ownPolicy(folder)),
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    },
  });
}

/** What gets much smaller. Pictures and fonts are packed as they are. */
const PACKS = /\.(js|css|svg|wasm|webmanifest)$/;
/** What was asked for, packed, by the hash of what it is: one file has many addresses, such as with `//`. */
const packed = new Map<number | bigint, Uint8Array<ArrayBuffer>>();

/**
 * The same app for a page that has no computer of its own, but a gateway: see `hosted.ts` of apps/web. Phones ask for it
 * over the internet, so it goes packed to a browser that `accepts` it, which what stands in front may not do.
 */
export async function gatewayApp(folder: string, pathname: string, accepts = ""): Promise<Response> {
  const response = await webApp(folder, pathname, await gatewayPolicy(folder));
  const { headers } = response;
  const isPage = headers.get("content-type")?.startsWith("text/html");
  if (!response.ok || !(isPage || PACKS.test(pathname))) return response;
  const body = isPage
    ? (await response.text()).replace("<head>", '<head><meta name="veynode-gateway">')
    : await response.bytes();
  headers.set("vary", "accept-encoding");
  if (!/\bgzip\b/.test(accepts)) return new Response(body, { headers });
  headers.set("content-encoding", "gzip");
  const hash = Bun.hash(body);
  const known = packed.get(hash) ?? Bun.gzipSync(body);
  packed.set(hash, known);
  return new Response(known, { headers });
}
