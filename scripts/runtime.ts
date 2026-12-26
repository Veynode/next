/**
 * All that is compiled of `veynode`: Bun, and this, which starts the code of the version that lies in files. So a
 * release only brings another code, and what is large comes again when it changes: see release.ts. A change here is one.
 *
 * The code is where `--code <main.js>` says, which is only for a package manager that puts the two elsewhere, or beside
 * this program, as the installers have it, or in the package that npm put this one into.
 */
import { existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const at = dirname(process.execPath);
const told = process.argv[2] === "--code" ? process.argv.splice(2, 2)[1] : undefined;
const cli = resolve(at, "../../..");
/** A `code` in the folder of somebody's project is not ours. */
const isInside = basename(cli) === "cli" && basename(dirname(cli)) === "@veynode";
const places =
  told === undefined ? [at, ...(isInside ? [cli] : [])].map((folder) => join(folder, "code/main.js")) : [told];
const code = places.find((file) => existsSync(file));
if (code === undefined) {
  console.error(`Veynode is not all there: ${places.join(" and ")} is missing. Install it again`);
  process.exit(1);
}
await import(pathToFileURL(resolve(code)).href);
