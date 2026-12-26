/**
 * Enforces the architecture. The tables below are its description; changing one is a decision, so ask first:
 * - ALLOWED: a workspace depends only on the workspaces its rule allows;
 * - LAYERS: inside a workspace a file imports only from its own layer and the ones below it;
 * - FORBIDDEN: some packages are not for some places.
 * Besides: `@veynode/*` imports are declared and go through the package's exports, nothing imports an app, no
 * relative import leaves its workspace, tsc knows every workspace, and a package past the size budget gets a warning.
 *
 * With files as arguments it tells only what is wrong in those, and nothing when all is well (for an editor's hook).
 */
import { Glob } from "bun";
import { existsSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, relative, resolve } from "node:path";

/** Which workspaces each workspace may depend on. */
const ALLOWED: Record<string, string[]> = {
  protocol: [],
  ui: [],
  keyboard: [],
  navigation: ["keyboard"],
  "virtual-list": [],
  crypto: ["protocol"],
  link: ["protocol", "crypto"],
  relay: ["protocol", "crypto"],
  chat: ["ui", "protocol", "keyboard", "virtual-list"],
  node: ["protocol", "crypto", "link", "relay"],
  web: ["ui", "chat", "link", "protocol", "navigation", "keyboard", "virtual-list"],
  "relay-cf": ["relay", "protocol", "crypto"],
  git: ["ui", "virtual-list"],
  website: ["protocol"],
  sandbox: ["protocol"],
};

/**
 * The layers in a workspace's `src`, top first. Names in one string stand beside each other and do not import one
 * another. `features/*`: any feature without a row of its own. `*`: everything else. A workspace that is not here
 * is one layer. What each layer is for is in AGENTS.md.
 */
const LAYERS: Record<string, string[]> = {
  web: ["router", "routes", "overlays", "features/*", "features/agents", "features/bench", "shell", "data navigation"],
  node: ["main", "server", "acp", "mcp", "bench folders", "store programs"],
  git: ["main", "page server", "git"],
  website: ["client router routeTree", "routes", "seo", "sections", "scene", "node parts", "links"],
  chat: ["index", "agent", "transcript apps", "parts composer", "room model"],
  ui: ["index", "ai composer", "diff face", "primitives sticker motion", "hooks lib"],
  navigation: ["react", "*"],
  keyboard: ["react", "*"],
};

/** With and without their prefix. */
const BUILT_IN = new RegExp(`^(bun|node)(:|$)|^(${builtinModules.join("|")})(/|$)`);
/** Packages that some places may not import (their tests may), and what to do instead. */
const FORBIDDEN: [spec: RegExp, place: RegExp, instead: string][] = [
  [
    BUILT_IN,
    /^(packages|apps\/web\/src|apps\/git\/src\/page)\//,
    "This runs in browsers: use web APIs, or do it in apps/node",
  ],
  [
    /^react(-dom)?(\/|$)/,
    /^packages\/(navigation|keyboard)\/src\/(?!react)/,
    "The core has no framework: use src/react",
  ],
  [
    /^@tanstack\/react-(?!query)/,
    /^apps\/web\/src\/(features|data)\//,
    "Use src/navigation.ts and @veynode/navigation/react",
  ],
  [/^@veynode\/(ui|navigation)/, /^apps\/web\/src\/data\//, "data does not draw or navigate: do it in a feature"],
  [/^@agentclientprotocol\//, /^(packages\/(?!protocol)|apps\/web)/, "Use the types of @veynode/protocol"],
];

/** The workspaces' npm scope. */
const SCOPE = "@veynode/";
const SIZE_BUDGET_LINES = 20_000;
/** The checkout a file is in. An editor's hook may run the script of another one, which would find nothing wrong. */
function checkoutOf(path: string): string | undefined {
  const folder = dirname(resolve(path));
  if (existsSync(resolve(folder, "scripts/check-deps.ts"))) return folder;
  return folder === dirname(folder) ? undefined : checkoutOf(folder);
}
const [asked] = process.argv.slice(2);
// Without a file it is this one: a worktree is in the folder of another checkout.
const ROOT = (asked !== undefined && checkoutOf(asked)) || resolve(import.meta.dir, "..");
/**
 * Static imports start a line, as oxfmt puts them, so comments and strings do not count. The last two are the file of a
 * worker, and CSS.
 */
const IMPORT =
  /^(?:import|export)\s*(?:[\w$*\s,]|\{[^}]*\})*?from\s*["']([^"']+)["']|^import\s*["']([^"']+)["']|\b(?:import(?:\.meta\.glob)?|require)\(\s*["'`]([^"'`]+)["'`]|\bnew URL\(\s*["']([^"']+)["'],\s*import\.meta\.url|^@(?:import|source|reference)\s+["']([^"']+)["']/gm;

type Workspace = { short: string; dir: string; isApp: boolean; deps: string[]; exports: string[] };

const workspaces: Workspace[] = [];
for await (const file of new Glob("{apps,packages}/*/package.json").scan(ROOT)) {
  // Local mockups, outside the workspace (see check-files.ts).
  if (dirname(file) === "apps/mockup") continue;
  const pkg = await Bun.file(resolve(ROOT, file)).json();
  const dir = dirname(resolve(ROOT, file));
  workspaces.push({
    short: String(pkg.name).replace(/^@veynode\//, ""),
    dir,
    isApp: file.startsWith("apps/"),
    deps: Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies })
      .filter((d) => d.startsWith("@veynode/"))
      .map((d) => d.slice(SCOPE.length)),
    exports: Object.keys(pkg.exports ?? {}).map((e) => e.replace(/^\.\/?/, "")),
  });
}

const byName = new Map(workspaces.map((w) => [w.short, w]));
const errors: string[] = [];
const warnings: string[] = [];

/** The layer of a path in `src`: its first folder or file, and for a feature that folder. */
const layerOf = (path: string) =>
  path
    .replace(/\.tsx?$/, "")
    .split("/", path.startsWith("features/") ? 2 : 1)
    .join("/");
/** How far down a layer is, or -1. */
const depthOf = (rows: string[], layer: string) =>
  [layer, layer.replace(/\/.*/, "/*"), "*"]
    .map((name) => rows.findIndex((row) => row.split(" ").includes(name)))
    .find((depth) => depth >= 0) ?? -1;

const tsconfigOf = (dir: string) => Bun.file(resolve(dir, "tsconfig.json")).text();
const rootConfig = await tsconfigOf(ROOT);

for (const w of workspaces) {
  const rel = relative(ROOT, w.dir);
  const allowed = ALLOWED[w.short];
  if (!allowed) {
    errors.push(`${rel}/package.json: no rule for "${w.short}" in scripts/check-deps.ts`);
    continue;
  }
  const config = await tsconfigOf(w.dir);
  if (!rootConfig.includes(`"${rel}"`)) errors.push(`tsconfig.json: no reference to ${rel}, so tsc skips it`);
  for (const d of w.deps) {
    const depends = `${rel}/package.json: depends on @veynode/${d}`;
    if (byName.get(d)?.isApp) errors.push(`${depends}, an app; apps are never dependencies`);
    else if (!allowed.includes(d)) errors.push(`${depends}; ${w.short} may only use: ${allowed.join(", ") || "none"}`);
    if (!config.includes(`/${d}"`)) errors.push(`${rel}/tsconfig.json: no reference to @veynode/${d}`);
  }

  const rows = LAYERS[w.short] ?? ["*"];
  const order = rows.join(" > ").replaceAll(/(?<=\w) (?=\w)/g, ", ");
  let lines = 0;
  for await (const file of new Glob("**/*.{ts,tsx,css}").scan(w.dir)) {
    if (/(^|\/)(node_modules|dist)\/|\.gen\.ts$/.test(file)) continue;
    const path = resolve(w.dir, file);
    const text = await Bun.file(path).text();
    lines += text.split("\n").length;
    const isTest = file.includes(".test.");
    // Tests may use any layer, and styles are in none.
    const layer = /^src\/.+\.tsx?$/.test(file) && !isTest ? layerOf(file.slice("src/".length)) : undefined;
    const depth = layer === undefined ? -1 : depthOf(rows, layer);
    if (layer !== undefined && depth < 0)
      errors.push(
        `${rel}/${file}: "${layer}" is no layer of ${w.short} (${order}). Put it in one of these, or ask first`,
      );
    for (const m of text.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? "";
      const where = `${rel}/${file}:${text.slice(0, m.index).split("\n").length}: "${spec}"`;
      for (const [what, place, instead] of FORBIDDEN)
        if (!isTest && what.test(spec) && place.test(`${rel}/${file}`))
          errors.push(`${where} is not for here. ${instead}`);
      if (spec.startsWith(SCOPE)) {
        const [name, ...sub] = spec.slice(SCOPE.length).split("/");
        const target = byName.get(name ?? "");
        if (!target) errors.push(`${where} names no workspace`);
        else if (target.isApp) errors.push(`${where} imports an app`);
        else if (target === w) {
          // Its layer would not show. Tests and demos have none.
          if (depth >= 0) errors.push(`${where} is its own package: import the file by its relative path`);
        } else if (!w.deps.includes(target.short)) errors.push(`${where} is not declared in ${rel}/package.json`);
        else if (!target.exports.includes(sub.join("/")))
          errors.push(`${where} is not in @veynode/${target.short}'s exports`);
      } else if (spec.startsWith(".")) {
        const to = resolve(dirname(path), spec);
        if (relative(w.dir, to).startsWith("..")) errors.push(`${where} reaches outside ${rel}`);
        const other = layerOf(relative(resolve(w.dir, "src"), to));
        const target = depthOf(rows, other);
        if (depth >= 0 && other !== layer && target >= 0 && target <= depth && rows[target] !== "*")
          errors.push(
            `${where}: ${layer} may not import ${other}, ${target < depth ? "above" : "beside"} it (${order}). ` +
              "Move what both need to a layer below, or pass it in from a layer above",
          );
      }
    }
  }
  if (lines > SIZE_BUDGET_LINES)
    warnings.push(`${rel}: ${lines} lines, past the ${SIZE_BUDGET_LINES}-line budget; consider splitting it`);
}

const only = process.argv.slice(2).map((file) => relative(ROOT, resolve(file)));
const told = only.length === 0 ? errors : errors.filter((e) => only.some((file) => e.startsWith(`${file}:`)));
for (const e of told) console.error(`error ${e}`);
if (only.length === 0) for (const w of warnings) console.warn(`warn  ${w}`);
if (told.length > 0) process.exit(1);
if (only.length === 0) console.log(`check-deps: ${workspaces.length} workspaces, rules hold`);
