/**
 * Keeps every workspace to what it ships. A file has to belong somewhere:
 * - the repository's and each workspace's top level hold only the entries listed here;
 * - `src` holds only code and styles;
 * - mockups, prototypes, screenshots and backups live in apps/mockup (local, not in git), nowhere else.
 * Files, exports and dependencies that nothing uses are knip's part (`bun run check:unused`).
 */
import { readdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");

const ROOT_ENTRIES = [
  ...[".gitignore", ".oxfmtrc.json", ".oxlintrc.json", ".tool-versions", "knip.json"],
  ...["package.json", "bun.lock", "tsconfig.base.json", "tsconfig.json"],
  ...["AGENTS.md", "CLAUDE.md", "README.md", "ARCHITECTURE.md", "TASKS.md"],
  // For whoever gets the code or gives some, and for making a release.
  ...["LICENSE", "LICENSE-GPL", "NOTICE", "CLA.md", "RELEASES.md", ".github"],
  ...["apps", "packages", "scripts"],
];

/** What every workspace has. */
const ENTRIES = ["README.md", "package.json", "src", "tsconfig.json"];

/** What one workspace has besides. Adding a line here is a decision: say in the change why it ships. */
const MORE: Record<string, string[]> = {
  // `public`: the icons and the manifest of the installed app, which have to keep their names.
  // `hosted`: what app.veynode.com has too, by the Worker of `wrangler.jsonc`.
  "apps/web": ["vite.config.ts", "public", "hosted", "wrangler.jsonc"],
  "apps/git": ["vite.config.ts"],
  // `public`: what has an address of its own. `demo`: how the app is built that runs in the page.
  "apps/website": ["vite.config.ts", "public", "demo", "wrangler.jsonc"],
  // Without the one it cannot be deployed, and the other makes its tables.
  "apps/relay-cf": ["wrangler.jsonc", "migrations"],
  // Packages for other projects too: their manuals and the demo their manual tests run on.
  "packages/keyboard": ["CHANGELOG.md", "REFERENCE.md", "RULES.md", "TESTING.md", "demo"],
  "packages/navigation": ["CHANGELOG.md", "RULES.md", "demo"],
  "packages/virtual-list": ["RULES.md", "demo"],
};

/** Outside the workspace and outside git. */
const MOCKUPS = "apps/mockup";

const SOURCE = [".ts", ".tsx", ".css"];

/** Made by tools or kept by one machine, and ignored by git. */
const GENERATED =
  /^(node_modules|dist|\.tanstack|\.wrangler|\.dev\.vars.*|\.env.*|\.DS_Store|.*\.log|.*\.tsbuildinfo)$/;
/** The same for the repository's top level, with the settings of editors and agents. */
const LOCAL = /^(\.git|\.claude|\.idea|\.vscode)$/;

const STRAY =
  /(^|[-_.])(mock-?ups?|mocks?|prototypes?|playground|(screen)?shots?|backup|bak|old|orig|tmp|temp)([-_.]|$)/i;

const errors: string[] = [];

const list = (dir: string) =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).filter((entry) => !GENERATED.test(entry.name));

function walk(dir: string, inSource: boolean): void {
  for (const entry of list(dir)) {
    const path = join(dir, entry.name);
    if (STRAY.test(entry.name)) errors.push(`${path}: mockups, screenshots and leftovers belong in ${MOCKUPS}`);
    else if (entry.isDirectory()) walk(path, inSource);
    else if (inSource && !SOURCE.includes(extname(entry.name)))
      errors.push(`${path}: src holds only ${SOURCE.join(", ")} files`);
  }
}

for (const entry of list("."))
  if (!ROOT_ENTRIES.includes(entry.name) && !LOCAL.test(entry.name))
    errors.push(`${entry.name}: not an entry of the repository's top level`);

let count = 0;
for (const group of ["apps", "packages"])
  for (const { name } of list(group)) {
    const workspace = join(group, name);
    if (workspace === MOCKUPS) continue;
    count++;
    const allowed = [...ENTRIES, ...(MORE[workspace] ?? [])];
    for (const entry of list(workspace)) {
      const path = join(workspace, entry.name);
      if (!allowed.includes(entry.name)) errors.push(`${path}: not part of the workspace`);
      else if (entry.isDirectory()) walk(path, entry.name === "src");
    }
  }
walk("scripts", true);

if (errors.length > 0) {
  for (const e of errors) console.error(`error ${e}`);
  console.error(
    "Remove it, or move it to apps/mockup. A new entry in scripts/check-files.ts is the owner's decision: ask first.",
  );
  process.exit(1);
}
console.log(`check-files: ${count} workspaces, nothing extra`);
