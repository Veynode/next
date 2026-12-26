import { createHash } from "node:crypto"
import { copyFile, readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, isRunnableDevEnvironment, type Plugin, type Rolldown, transformWithOxc } from "vite"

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

/**
 * Each in a file of its own. A file's name is its content, and what imports it has that name in it: with all in one, a
 * word changed in the app gave nearly every file another name, and a new build was fetched whole.
 */
const codeSplitting: Rolldown.CodeSplittingOptions = {
  groups: [
    // What the first page needs of the packages, and Vite's own part that these import: it must not import the app.
    { name: "vendor", test: /\/node_modules\//, tags: ["$initial"], priority: 3 },
    // Without what its files import besides, which no first page uses: that would bring zod.
    { name: "app", tags: ["$initial"], priority: 2, includeDependenciesRecursively: false },
    // What reads Markdown and measures it. These bring the rest of it with them, and no grammars or formulas.
    { name: "markdown", test: /\/node_modules\/(streamdown|@streamdown\/cjk|@chenglou\/pretext)\//, priority: 1 },
  ],
}

/** Every page waits for the first script and what it imports, and one import too many brings a whole chat there unseen. */
const FIRST_SCRIPT_KB = 990
const firstScript: Plugin = {
  name: "veynode:first-script",
  apply: "build",
  generateBundle(_, bundle) {
    if (this.environment.name !== "client") return
    const first = new Set<string>()
    let length = 0
    const add = (name: string) => {
      const chunk = bundle[name]
      if (chunk?.type !== "chunk" || first.has(name)) return
      first.add(name)
      length += chunk.code.length
      chunk.imports.forEach(add)
    }
    for (const chunk of Object.values(bundle)) if (chunk.type === "chunk" && chunk.isEntry) add(chunk.fileName)
    if (length < FIRST_SCRIPT_KB * 1000) return
    this.error(
      `The first script has ${Math.round(length / 1000)} kB with what it imports, more than ${FIRST_SCRIPT_KB}. Load what ` +
        "not every page needs with later() of src/shell/later.tsx, and take what is known of a chat from @veynode/chat/log.",
    )
  },
}

/**
 * Has the documents that a wide screen opens on Overview name the code of it: that is asked for together with the
 * first script then, and not after it. A phone never shows that page, and does without.
 */
const wideHome: Plugin = (() => {
  let script = ""
  return {
    name: "veynode:wide-home",
    enforce: "post",
    apply: "build",
    generateBundle(_, bundle) {
      if (this.environment.name !== "client") return
      const chunks = Object.values(bundle).filter((file) => file.type === "chunk")
      const filesOf = (name: string, found = new Set<string>()): Set<string> => {
        const chunk = bundle[name]
        if (chunk?.type !== "chunk" || found.has(name)) return found
        found.add(name)
        chunk.imports.forEach((other) => filesOf(other, found))
        return found
      }
      const first = new Set(chunks.filter(({ isEntry }) => isEntry).flatMap(({ fileName }) => [...filesOf(fileName)]))
      const page = chunks.find(({ facadeModuleId }) => facadeModuleId?.endsWith("/overview/OverviewPage.tsx"))
      if (!page) return this.error("Overview has no script of its own: see src/routes/overview.tsx")
      const names = [...filesOf(page.fileName)].filter((name) => !first.has(name))
      const styles = names.flatMap((name) => {
        const chunk = bundle[name]
        return chunk?.type === "chunk" ? [...(chunk.viteMetadata?.importedCss ?? [])] : []
      })
      const { base } = this.environment.config
      const files = JSON.stringify([...names, ...new Set(styles)].map((name) => base + name))
      // `md` of the styles, from which on there is a list beside the page. Browsers do not heed `media` on such a link.
      // `crossOrigin` as Vite asks for the styles, or they come twice.
      script = `if(matchMedia("(min-width:768px)").matches)for(const href of ${files})document.head.append(Object.assign(document.createElement("link"),href.endsWith(".css")?{rel:"preload",as:"style",crossOrigin:"",href}:{rel:"modulepreload",href}))`
    },
    buildApp: {
      // As in `policy`: the pages are written before.
      order: "post",
      async handler({ environments }) {
        const out = environments.client!.config.build.outDir
        for (const page of ["index.html", "overview/index.html"]) {
          const file = join(out, page)
          await writeFile(
            file,
            (await readFile(file, "utf8")).replace("</head>", () => `<script>${script}</script></head>`),
          )
        }
      },
    },
  }
})()

const WORKER = new URL("./src/router/service-worker.ts", import.meta.url)
/** What is behind `HOSTED`: a computer's page never loads it (src/data/hosted.ts). */
const ONLY_GATEWAY = /\/src\/(data\/far|features\/gate)\//
/**
 * Writes the service worker, with the files it keeps from the start: the first script, what that loads by itself right
 * after (shell/later.tsx), and what those need. Not what few chats need: the grammars of the languages, or formulas.
 * What only a gateway's page needs is a list of its own, as the same build is a computer's page too.
 */
const serviceWorker: Plugin = {
  name: "veynode:service-worker",
  apply: "build",
  async generateBundle(_, bundle) {
    if (this.environment.name !== "client") return
    const isHosted = this.environment.config.base !== "/"
    const files = new Set(Object.keys(bundle).filter((name) => name.endsWith(".css")))
    const gatewayFiles = new Set<string>()
    const addTo = (list: Set<string>, name: string) => {
      const chunk = bundle[name]
      if (chunk?.type !== "chunk" || files.has(name) || list.has(name)) return
      if (list === files && !isHosted && ONLY_GATEWAY.test(chunk.facadeModuleId ?? "")) return
      list.add(name)
      chunk.imports.forEach((other) => addTo(list, other))
      if (chunk.isEntry) chunk.dynamicImports.forEach((other) => addTo(list, other))
    }
    const chunks = Object.values(bundle).filter((file) => file.type === "chunk")
    // The terminal's too: a page that is open while Veynode is updated finds its own only here.
    for (const chunk of chunks) if (chunk.isEntry || chunk.name === "screen") addTo(files, chunk.fileName)
    // Also the button for a passkey: whoever is signed out on a page of the build before finds it only here.
    for (const { isEntry, name, dynamicImports } of chunks)
      if (isEntry || name === "SignIn") dynamicImports.forEach((name) => addTo(isHosted ? files : gatewayFiles, name))
    for (const chunk of chunks)
      if (!files.has(chunk.fileName)) chunk.viteMetadata?.importedCss.forEach((name) => files.delete(name))
    const FILES = [...files].toSorted()
    const GATEWAY_FILES = [...gatewayFiles].toSorted()
    const { code } = await transformWithOxc(await readFile(WORKER, "utf8"), WORKER.pathname)
    const BUILD = createHash("sha256")
      // The policy too: the document is kept with the one it came with.
      .update(JSON.stringify([FILES, GATEWAY_FILES, code, policyOf([])]))
      .digest("hex")
      .slice(0, 12)
    const given = Object.entries({ BUILD, FILES, GATEWAY_FILES })
    const source = [...given.map(([name, value]) => `const ${name} = ${JSON.stringify(value)}`), code].join("\n")
    this.emitFile({ type: "asset", fileName: "sw.js", source })
  },
}

/**
 * What a gateway's page may load, and nothing else: it has the way into the person's computers. The scripts in the pages
 * themselves are named by their hashes. A worker has the policy its own file came with, so all files get this.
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
    // A video or a sound of a chat: from the service worker in parts, or once all of it is here.
    "media-src 'self' blob:",
    // Vite puts a small one into the styles.
    "font-src 'self' data:",
    // Also the relay: Chrome and Safari 16 take 'self' for wss too. A picture that is saved is read from where it is.
    "connect-src 'self' data: blob:",
    "worker-src 'self'",
    // An MCP App, in the page that the gateway has for it, which has rules of its own.
    "frame-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ")

/** Cloudflare leaves out a longer line of `_headers`, and then nothing holds the page to its policy. */
const MOST_OF_A_LINE = 2000

/** What Cloudflare says of a file by itself. */
const REVALIDATE = "public, max-age=0, must-revalidate"

/** `bun run build:hosted`: the same app as on a computer, for app.veynode.com, which only sends files. */
const isApp = process.env.VEYNODE_HOSTED === "1"
/** What a gateway of one's own writes into a page as it sends it. And without https a browser gives the page no keys. */
const MARK = `<meta name="veynode-gateway"><script>if(!isSecureContext)location.protocol="https:"</script>`

/**
 * Writes that policy: for app.veynode.com, and for veynode.com/next/ where that was before, into `_headers`, beside
 * install.sh and install.ps1, which are there too. And else into `gateway-policy`, for a gateway of one's own: it sends
 * the same files as a computer (apps/node/src/server/web.ts).
 */
const policy: Plugin = {
  name: "veynode:policy",
  enforce: "post",
  apply: "build",
  buildApp: {
    // Start writes the pages in this step too, and its plugin comes before.
    order: "post",
    async handler({ config, environments }) {
      const out = environments.client!.config.build.outDir
      const scripts = new Set<string>()
      // Start's own script has the page's route in it, so it is another one in each.
      for (const file of await readdir(out, { recursive: true })) {
        if (!file.endsWith(".html")) continue
        let html = await readFile(join(out, file), "utf8")
        if (isApp) {
          html = html.replace("<head>", `<head>${MARK}`)
          if (!html.includes(MARK)) this.error(`${file} has no <head> to mark`)
          await writeFile(join(out, file), html)
        }
        for (const [, script] of html.matchAll(/<script\b[^>]*>(.*?)<\/script>/gs))
          if (script) scripts.add(`'sha256-${createHash("sha256").update(script).digest("base64")}'`)
      }
      if (config.base === "/" && !isApp) return await writeFile(join(out, "gateway-policy"), policyOf(scripts))
      const line = `  Content-Security-Policy: ${policyOf(scripts)}`
      if (line.length > MOST_OF_A_LINE)
        this.error(
          `The policy has ${line.length} characters, more than Cloudflare takes. Each page the build writes adds 53: ` +
            "leave some out with prerender.filter, and the host sends 404.html for them.",
        )
      const others = [
        "X-Content-Type-Options: nosniff",
        "Referrer-Policy: no-referrer",
        // Search engines are for the website: here is nothing to read before the person signs in.
        "X-Robots-Tag: noindex",
        "Strict-Transport-Security: max-age=31536000",
        // Else Cloudflare writes the script of its statistics into the pages, where the policy stops it.
        `Cache-Control: ${REVALIDATE}, no-transform`,
      ]
      // Cloudflare compresses nothing that has it, so the scripts and styles go without.
      const assets = [`${config.base}assets/*`, "  ! Cache-Control", `  Cache-Control: ${REVALIDATE}`]
      await writeFile(
        join(out, "_headers"),
        [`${config.base}*`, line, ...others.map((one) => `  ${one}`), ...assets, ""].join("\n"),
      )
      for (const script of ["install.sh", "install.ps1"]) await copyFile(join("hosted", script), join(out, script))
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
  environments: { client: { build: { rolldownOptions: { output: { codeSplitting } } } } },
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
    wideHome,
    serviceWorker,
    policy,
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
      // With `--base /next/`: a gateway, see README.md. The one it asks is not in a folder.
      "/next/api": { target: "http://127.0.0.1:11480", ws: true, rewrite: (path) => path.slice("/next".length) },
    },
  },
})
