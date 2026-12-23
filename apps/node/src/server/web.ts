import { join } from "node:path";

/**
 * Nobody may frame it, or a web page could have the person press a button here that they do not see. And an App cannot
 * lead its frame to anywhere but the hosts of the Apps, which would be a way out for what it knows.
 */
const POLICY = "frame-ancestors 'none'; frame-src http://*.localhost:*";

/**
 * The web app, for the browsers on this computer. `folder`: what `bun run --cwd apps/web build` made. Its 404.html is
 * the document of every address of the app, as in its service worker. A file that is not there is no address of it.
 */
export async function webApp(folder: string, pathname: string, policy = POLICY): Promise<Response> {
  const file = Bun.file(join(folder, /\.\w+$/.test(pathname) ? pathname : "404.html"));
  if (!(await file.exists())) return new Response("Not found", { status: 404 });
  return new Response(file, {
    headers: {
      // The name of an asset is its content. The rest is another one after an update.
      "cache-control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
      "content-security-policy": policy,
      "x-content-type-options": "nosniff",
    },
  });
}

/** The same app for a page that has no computer of its own, but a gateway: see `hosted.ts` of apps/web. */
export async function gatewayApp(folder: string, pathname: string): Promise<Response> {
  // One line, which the build has written for this: what such a page may load.
  const policy = (await Bun.file(join(folder, "gateway-policy")).text()).trim();
  const response = await webApp(folder, pathname, policy);
  if (!response.headers.get("content-type")?.startsWith("text/html")) return response;
  const html = (await response.text()).replace("<head>", '<head><meta name="veynode-gateway">');
  return new Response(html, { headers: response.headers });
}
