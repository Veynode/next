import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, isRunnableDevEnvironment, type Plugin, transformWithOxc } from "vite"

/** The stack reads the route table once, when the page opens, so a change to it needs a fresh page. */
const reloadOnRouteChange: Plugin = {
  name: "veynode:reload-on-route-change",
  apply: "serve",
  hotUpdate({ file, type }) {
    if (this.environment.name !== "client" || !/\/src\/(routes\/|routeTree\.gen|navigation\.ts)/.test(file)) return
    // A route file that comes or goes changes routeTree.gen.ts a moment later: reload then, not before.
    if (type !== "update") return
    this.environment.hot.send({ type: "full-reload" })
    return []
  },
}

/**
 * An install can bring another copy of Vite while the server runs. When it restarts by itself, Start gets that copy, does
 * not know the server for its own, and answers every page with a 404. An error here keeps the server as it was.
 */
const oneVite: Plugin = {
  name: "veynode:one-vite",
  apply: "serve",
  configureServer({ environments }) {
    if (!isRunnableDevEnvironment(environments.ssr))
      throw new Error("Vite was installed again while this server ran. Stop it, then run `bun run dev:web` again.")
  },
}

/** Every page waits for the first script, and one import too many brings a whole chat into it unseen. */
const FIRST_SCRIPT_KB = 1150
const firstScript: Plugin = {
  name: "veynode:first-script",
  apply: "build",
  generateBundle(_, bundle) {
    if (this.environment.name !== "client") return
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== "chunk" || !chunk.isEntry || chunk.code.length < FIRST_SCRIPT_KB * 1000) continue
      const kb = Math.round(chunk.code.length / 1000)
      this.error(
        `The first script has ${kb} kB, more than ${FIRST_SCRIPT_KB}. Load what not every page needs with later() of ` +
          "src/shell/later.tsx, and take what is known of a chat from @veynode/chat/log.",
      )
    }
  },
}

const WORKER = new URL("./src/router/service-worker.ts", import.meta.url)
/**
 * Writes the service worker, with the files it keeps from the start: the first script, what that loads by itself right
 * after (shell/later.tsx), and what those need. Not what few chats need: the grammars of the languages, or formulas.
 */
const serviceWorker: Plugin = {
  name: "veynode:service-worker",
  apply: "build",
  async generateBundle(_, bundle) {
    if (this.environment.name !== "client") return
    const files = new Set(Object.keys(bundle).filter((name) => name.endsWith(".css")))
    const add = (name: string) => {
      const chunk = bundle[name]
      if (chunk?.type !== "chunk" || files.has(name)) return
      files.add(name)
      chunk.imports.forEach(add)
      if (chunk.isEntry) chunk.dynamicImports.forEach(add)
    }
    // The terminal's too: a page that is open while Veynode is updated finds its own only here.
    for (const chunk of Object.values(bundle))
      if (chunk.type === "chunk" && (chunk.isEntry || chunk.name === "screen")) add(chunk.fileName)
    for (const chunk of Object.values(bundle))
      if (chunk.type === "chunk" && !files.has(chunk.fileName))
        chunk.viteMetadata?.importedCss.forEach((name) => files.delete(name))
    const FILES = Array.from(files, (name) => `/${name}`).toSorted()
    const { code } = await transformWithOxc(await readFile(WORKER, "utf8"), WORKER.pathname)
    const BUILD = createHash("sha256")
      .update(JSON.stringify([FILES, code]))
      .digest("hex")
      .slice(0, 12)
    const source = `const BUILD = ${JSON.stringify(BUILD)}\nconst FILES = ${JSON.stringify(FILES)}\n${code}`
    this.emitFile({ type: "asset", fileName: "sw.js", source })
  },
}

/** The styles of KaTeX name each of its fonts in three formats. Every browser takes the first. */
const oneFormat: Plugin = {
  name: "veynode:one-format",
  enforce: "pre",
  transform: {
    filter: { id: /\/katex[^/]*\.css$/ },
    handler: (code) => code.replace(/,\s*url\([^)]*\.(?:woff|ttf)\) format\("[^"]*"\)/g, ""),
  },
}

/** Streamdown brings the whole of these and uses a part. */
const part = (file: string) => fileURLToPath(new URL(`../../packages/ui/src/lib/${file}`, import.meta.url))

/** Which of the development servers on this computer it is: see apps/node/src/main.ts. */
const nth = Number(process.env.VEYNODE_DEV ?? 0)

export default defineConfig({
  // Not `--outDir`: the pages are written by a second Vite, which only reads this file. See scripts/check.ts.
  build: { outDir: process.env.VEYNODE_WEB_OUT ?? "dist" },
  plugins: [
    tanstackStart({
      client: { entry: "router/client.tsx" },
      // The build writes every page as a static document; see App in routes/__root.tsx.
      prerender: { enabled: true },
      // And 404.html, which static hosts send for every other address, such as a chat (a router "shell").
      pages: [{ path: "/?shell", prerender: { outputPath: "/404.html", headers: { "X-TSS_SHELL": "true" } } }],
      // Not split by route: what a chat, a new chat and a screen need loads right after the first page (shell/later.tsx).
      router: { codeSplittingOptions: { defaultBehavior: [] }, quoteStyle: "double" },
    }),
    react({ compiler: true }),
    tailwindcss(),
    oneFormat,
    reloadOnRouteChange,
    oneVite,
    firstScript,
    serviceWorker,
  ],
  resolve: {
    alias: [
      { find: "tailwind-merge", replacement: part("tailwind-merge.ts") },
      { find: "remark-gfm", replacement: part("remark-gfm.ts") },
      { find: /^remark-cjk-friendly(-gfm-strikethrough)?$/, replacement: "remark-cjk-friendly$1/parseOnly" },
    ],
  },
  // The worker that colours code loads each language when it is needed.
  worker: { format: "es" },
  server: {
    host: "127.0.0.1",
    port: 5330 + nth,
    strictPort: true,
    // The node of `bun run dev:node`. It checks which page asks, so the browser's Origin goes through as it is.
    proxy: { "/link": { target: `ws://127.0.0.1:${11422 + 100 * nth}`, ws: true } },
  },
})
