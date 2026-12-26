import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, cp, readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const DEMO = fileURLToPath(new URL("dist/demo", import.meta.url));
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const out = process.env.VEYNODE_WEBSITE_OUT ?? "dist/site";

/*
 * What each page may load, and nothing else. veynode.com/next, where the app was before, has the same origin, so a script
 * that got in here would reach who is signed in there.
 */
const COMMON = ["base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'"];
const COUNTING = "https://static.cloudflareinsights.com";
const PAGE = [
  "default-src 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // What Cloudflare counts visits with: it puts this script into each page as it hands that out.
  "connect-src 'self' https://cloudflareinsights.com",
  "frame-src 'self'",
  "manifest-src 'self'",
  ...COMMON,
];

/** Cloudflare leaves out a longer line of `_headers`, and then there is no policy. */
const MOST_OF_A_LINE = 2000;

/** The scripts that are in these pages, by their hashes. */
async function scriptsIn(files: string[]): Promise<string> {
  const found = new Set<string>();
  for (const file of files)
    for (const [, script] of (await readFile(file, "utf8")).matchAll(/<script\b[^>]*>(.*?)<\/script>/gs))
      if (script) found.add(`'sha256-${createHash("sha256").update(script).digest("base64")}'`);
  return [...found].join(" ");
}

const rule = (path: string, policy: string) => {
  const line = `  Content-Security-Policy: ${policy}`;
  if (line.length > MOST_OF_A_LINE)
    throw new Error(`The policy of ${path} has ${line.length} characters, more than Cloudflare takes`);
  // One path can match several rules, and a page keeps to every policy it gets.
  return `\n${path}\n  ! Content-Security-Policy\n${line}\n`;
};

/** For `_headers` of the pages in `out`. `appPolicy`: the file with that of the page an App of the demo runs in. */
async function policiesOf(out: string, appPolicy: string): Promise<string> {
  const pages = (await readdir(out)).filter((name) => name.endsWith(".html")).map((name) => join(out, name));
  const rules = [rule("/*", [...PAGE, `script-src 'self' ${COUNTING} ${await scriptsIn(pages)}`].join("; "))];
  const demo = join(out, "demo");
  if (existsSync(join(demo, "start.html")))
    rules.push(
      // As the app has it at app.veynode.com (apps/web/vite.config.ts).
      rule(
        "/demo/*",
        [
          ...PAGE.map((part) => (part.startsWith("connect-src") ? "connect-src 'self' data: blob:" : part)),
          `script-src 'self' 'wasm-unsafe-eval' ${await scriptsIn([join(demo, "start.html")])}`,
          "media-src blob:",
          "worker-src 'self'",
        ].join("; "),
      ),
      // The page in the web tab of the demo. What the app asks of it is run in it as text (demo/wire.ts).
      rule(
        "/demo/tide",
        [
          "default-src 'none'",
          "style-src 'unsafe-inline'",
          "img-src 'self' data:",
          "font-src 'self'",
          `script-src 'unsafe-eval' ${await scriptsIn([join(demo, "tide.html")])}`,
          ...COMMON,
        ].join("; "),
      ),
      rule("/demo/app", await readFile(appPolicy, "utf8")),
    );
  return rules.join("");
}

/** After the pages are written: each has a script of its own, which the policy names by its hash. */
const policy: Plugin = {
  name: "veynode:policy",
  enforce: "post",
  apply: "build",
  buildApp: {
    order: "post",
    async handler({ environments }) {
      const out = environments.client!.config.build.outDir;
      await appendFile(join(out, "_headers"), await policiesOf(out, `${DEMO}-app-policy`));
    },
  },
};

/**
 * The app in the frames of the page, as `bun run demo` has built it: beside the page as it is, since Vite would change
 * its scripts and load them twice. Without it the page shows pictures of the app.
 */
const demo: Plugin = {
  name: "veynode:demo",
  configureServer({ middlewares }) {
    middlewares.use("/demo", async (request, response, next) => {
      const path = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
      const folder = path.startsWith("/pages/") ? fileURLToPath(new URL("public/demo", import.meta.url)) : DEMO;
      const name = extname(path) ? path : `${path}.html`;
      const type = TYPES[extname(name)];
      if (path.includes("..") || !type || !existsSync(folder + name)) return next();
      response.setHeader("content-type", type);
      response.end(await readFile(folder + name));
    });
  },
  buildApp: {
    order: "post",
    async handler({ environments }) {
      if (existsSync(DEMO)) await cp(DEMO, `${environments.client!.config.build.outDir}/demo`, { recursive: true });
      else this.warn("The app of the page is not there: `bun run demo` builds it.");
    },
  },
};

export default defineConfig({
  build: { outDir: out, assetsDir: "scripts" },
  plugins: [
    tanstackStart({
      prerender: { enabled: true, crawlLinks: false },
      pages: [
        { path: "/" },
        { path: "/install", prerender: { outputPath: "/install.html" } },
        { path: "/compare", prerender: { outputPath: "/compare.html" } },
        { path: "/web-app", prerender: { outputPath: "/web-app.html" } },
        { path: "/mcp-apps", prerender: { outputPath: "/mcp-apps.html" } },
        { path: "/self-hosting", prerender: { outputPath: "/self-hosting.html" } },
        { path: "/claude-code-on-phone", prerender: { outputPath: "/claude-code-on-phone.html" } },
        { path: "/localhost-on-phone", prerender: { outputPath: "/localhost-on-phone.html" } },
        { path: "/several-computers", prerender: { outputPath: "/several-computers.html" } },
        { path: "/remote-desktop", prerender: { outputPath: "/remote-desktop.html" } },
        { path: "/privacy", prerender: { outputPath: "/privacy.html" } },
        { path: "/404", prerender: { outputPath: "/404.html" } },
      ],
      router: { quoteStyle: "double", semicolons: true },
    }),
    react(),
    demo,
    policy,
  ],
  server: { host: "127.0.0.1", port: 5341, strictPort: true },
});
