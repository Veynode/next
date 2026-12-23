import { createHash } from "node:crypto"
import { copyFile, readdir, readFile, writeFile } from "node:fs/promises"
import { basename, join } from "node:path"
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

/**
 * What only the app of veynode.com loads is behind `HOSTED`. Rolldown takes such a branch out of the app that a node
 * serves, but has made its chunks before that.
 */
const usedChunks: Plugin = {
  name: "veynode:used-chunks",
  apply: "build",
  generateBundle(_, bundle) {
    if (this.environment.name !== "client") return
    const used = new Set<string>()
    const use = (name: string) => {
      const chunk = bundle[name]
      if (chunk?.type !== "chunk" || used.has(name)) return
      used.add(name)
      chunk.imports.forEach(use)
      for (const later of chunk.dynamicImports) if (chunk.code.includes(basename(later))) use(later)
    }
    const chunks = Object.values(bundle).filter((file) => file.type === "chunk")
    for (const { isEntry, fileName } of chunks) if (isEntry) use(fileName)
    for (const { fileName } of chunks) if (!used.has(fileName)) delete bundle[fileName]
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
    const FILES = [...files].toSorted()
    const { code } = await transformWithOxc(await readFile(WORKER, "utf8"), WORKER.pathname)
    const BUILD = createHash("sha256")
      // The policy too: the document is kept with the one it came with.
      .update(JSON.stringify([FILES, code, policyOf([])]))
      .digest("hex")
      .slice(0, 12)
    const source = `const BUILD = ${JSON.stringify(BUILD)}\nconst FILES = ${JSON.stringify(FILES)}\n${code}`
    this.emitFile({ type: "asset", fileName: "sw.js", source })
  },
}

/**
 * What a page of veynode.com/next/ may load, and nothing else: it has the way into the person's computers. The scripts in
 * the pages themselves are named by their hashes. A worker has the policy its own file came with, so all files get this.
 */
const policyOf = (scripts: Iterable<string>) =>
  [
    "default-src 'none'",
    // Ghostty is WebAssembly.
    `script-src 'self' 'wasm-unsafe-eval' ${[...scripts].join(" ")}`,
    // The stack and the keyboard write rules, and an agent's HTML has styles.
    "style-src 'self' 'unsafe-inline'",
    // Those in a chat, the logo as a phone's launch image, and the pointer of another computer.
    "img-src 'self' data: blob:",
    // Vite puts a small one into the styles.
    "font-src 'self' data:",
    // Also the relay: Chrome and Safari 16 take 'self' for wss too. A picture that is saved is read from where it is.
    "connect-src 'self' data: blob:",
    "worker-src 'self'",
    // An MCP App, in the page that apps/relay-cf has for it, which has rules of its own.
    "frame-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ")

/** Cloudflare leaves out a longer line of `_headers`, and then nothing holds the page to its policy. */
const MOST_OF_A_LINE = 2000

/** What veynode.com/next/ has besides the app: install.sh, and the headers of all its files. */
const hosted: Plugin = {
  name: "veynode:hosted",
  enforce: "post",
  apply: ({ base }, { command }) => command === "build" && base === "/next/",
  buildApp: {
    // Start writes the pages in this step too, and its plugin comes before.
    order: "post",
    async handler({ environments }) {
      const out = environments.client!.config.build.outDir
      await copyFile("hosted/install.sh", join(out, "install.sh"))
      const scripts = new Set<string>()
      // Start's own script has the page's route in it, so it is another one in each.
      for (const file of await readdir(out, { recursive: true })) {
        if (!file.endsWith(".html")) continue
        for (const [, script] of (await readFile(join(out, file), "utf8")).matchAll(/<script\b[^>]*>(.*?)<\/script>/gs))
          if (script) scripts.add(`'sha256-${createHash("sha256").update(script).digest("base64")}'`)
      }
      const policy = `  Content-Security-Policy: ${policyOf(scripts)}`
      if (policy.length > MOST_OF_A_LINE)
        this.error(
          `The policy has ${policy.length} characters, more than Cloudflare takes. Each page the build writes adds 53: ` +
            "leave some out with prerender.filter, and the host sends 404.html for them.",
        )
      const others = [
        "X-Content-Type-Options: nosniff",
        "Referrer-Policy: no-referrer",
        "Strict-Transport-Security: max-age=31536000",
      ]
      await writeFile(join(out, "_headers"), ["/next/*", policy, ...others.map((line) => `  ${line}`), ""].join("\n"))
    },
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
    usedChunks,
    serviceWorker,
    hosted,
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
    proxy: {
      "/link": { target: `ws://127.0.0.1:${11422 + 100 * nth}`, ws: true },
      // With `--base /next/`: the accounts and the relay, which are under the same address there. See apps/relay-cf.
      "/next/api": { target: "http://127.0.0.1:11480", ws: true },
    },
  },
})
