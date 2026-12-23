import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** What the page asks its server for, when it shows the first file in that language: all of them are 2 MB. */
const grammars = new Map<string, string>();
const languages: Plugin = {
  name: "git:languages",
  enforce: "pre",
  async resolveId(id, importer) {
    const name = /^shiki\/langs\/(\w+)\.mjs$/.exec(id)?.[1];
    if (!name) return undefined;
    const file = await this.resolve(id, importer, { skipSelf: true });
    grammars.set(name, file!.id);
    return `\0${id}.js`;
  },
  load(id) {
    const name = /^\0shiki\/langs\/(\w+)\.mjs\.js$/.exec(id)?.[1];
    if (!name) return undefined;
    const page = fileURLToPath(new URL("src/page/host.ts", import.meta.url));
    // Asked each time it is awaited: this runs once in one file, and a language may fail to come.
    const ask = `(...done) => language(${JSON.stringify(name)}).then(...done)`;
    return `import { language } from ${JSON.stringify(page)}; export default { then: ${ask} }`;
  },
  async generateBundle() {
    for (const [name, file] of grammars) {
      const { default: grammar } = (await import(file)) as { default: unknown };
      this.emitFile({ type: "asset", fileName: `languages/${name}.json`, source: JSON.stringify(grammar) });
    }
  },
};

/** An App's page is one HTML text: its host lets it load nothing from an address. */
const oneFile: Plugin = {
  name: "git:one-file",
  generateBundle: {
    // After Vite has filled in what its other parts left open in the script.
    order: "post",
    handler(_, bundle) {
      let script = "";
      let style = "";
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === "chunk") script += file.code;
        else if (name.endsWith(".css")) style += String(file.source);
        if (!name.startsWith("languages/")) delete bundle[name];
      }
      // Veynode says soon if it is dark. Until then it is as the panel around it, which a frame is told here; in Safari,
      // as the system. Before anything is drawn, or the page is white for a moment.
      const theme =
        'document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches)';
      const head =
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
        `<meta name="color-scheme" content="light dark"><script>${theme}</script>`;
      // In a script these would end it, or start a comment. Both stand in texts only, where a backslash changes nothing.
      // And of a zero byte, which the minifier writes as it is, HTML would make another character.
      const inline = script.replaceAll(/<(?=\/script|!--)/gi, "\\x3c").replaceAll("\0", "\\x00");
      this.emitFile({
        type: "asset",
        fileName: "page.html",
        source: `${head}<title>Git</title><style>${style}</style><body><div id="root"></div><script type="module">${inline}</script>`,
      });
    },
  },
};

export default defineConfig({
  plugins: [languages, react({ compiler: true }), tailwindcss(), oneFile],
  build: {
    // The server is built into the same folder.
    emptyOutDir: false,
    cssCodeSplit: false,
    // The font too.
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    modulePreload: false,
    chunkSizeWarningLimit: 4000,
    rolldownOptions: { input: "src/page/main.tsx", output: { codeSplitting: false } },
  },
});
