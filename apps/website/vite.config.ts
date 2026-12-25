import { existsSync } from "node:fs";
import { cp, readFile } from "node:fs/promises";
import { extname } from "node:path";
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
        { path: "/remote-desktop", prerender: { outputPath: "/remote-desktop.html" } },
        { path: "/privacy", prerender: { outputPath: "/privacy.html" } },
        { path: "/404", prerender: { outputPath: "/404.html" } },
      ],
      router: { quoteStyle: "double", semicolons: true },
    }),
    react(),
    demo,
  ],
  server: { host: "127.0.0.1", port: 5341, strictPort: true },
});
