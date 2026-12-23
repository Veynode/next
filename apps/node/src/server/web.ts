import { join } from "node:path";

/**
 * The web app, for the browsers on this computer. `folder`: what `bun run --cwd apps/web build` made. Its 404.html is
 * the document of every address of the app, as in its service worker. A file that is not there is no address of it.
 */
export async function webApp(folder: string, pathname: string): Promise<Response> {
  const file = Bun.file(join(folder, /\.\w+$/.test(pathname) ? pathname : "404.html"));
  if (!(await file.exists())) return new Response("Not found", { status: 404 });
  return new Response(file, {
    headers: {
      // The name of an asset is its content. The rest is another one after an update.
      "cache-control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
      // Else a web page could have the person press a button here that they do not see.
      "content-security-policy": "frame-ancestors 'none'",
      "x-content-type-options": "nosniff",
    },
  });
}
