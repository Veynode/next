/**
 * Every check at once (`bun run check`): one line when all is well, otherwise only what failed, cut short, so that
 * whoever reads it, a person or an agent, does not read through what is fine. The linter's warnings are left to
 * `bun run lint`.
 */
import { rmSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
/** Of one check's output. The rest is a command away. */
const MOST_LINES = 40;
const LAYERS = "bun scripts/check-deps.ts";
const TYPES = "tsc -b";
const CHECKS = [
  TYPES,
  "oxlint --quiet",
  "oxfmt --check",
  "bun scripts/check-files.ts",
  "knip --no-progress",
  "bun run test --only-failures",
  // Writes every page without a window. The second is the one for app.veynode.com, with its policy, the third that for
  // the address before.
  "bun run --cwd apps/web build --logLevel error --bypass-lock",
  "bun run --cwd apps/web build:hosted --logLevel error --bypass-lock",
  "bun run --cwd apps/web build:next --logLevel error --bypass-lock",
  "bun run --cwd apps/website build --logLevel error",
];

/** Not `dist`: another session may be building too, or checking. */
const VEYNODE_WEB_OUT = `${ROOT}/apps/web/node_modules/.check/${process.pid}`;
const VEYNODE_WEBSITE_OUT = `${ROOT}/apps/website/node_modules/.check/${process.pid}`;
process.on("exit", () => {
  for (const out of [VEYNODE_WEB_OUT, VEYNODE_WEBSITE_OUT]) rmSync(out, { recursive: true, force: true });
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));
const env = {
  ...process.env,
  VEYNODE_WEB_OUT,
  VEYNODE_WEBSITE_OUT,
  PATH: `${ROOT}/node_modules/.bin:${process.env.PATH}`,
  NO_COLOR: "1",
};

/** Whether it went well; what it said, if not. */
async function passes(command: string): Promise<boolean> {
  const child = Bun.spawn(command.split(" "), { cwd: ROOT, env, stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([child.stdout.text(), child.stderr.text(), child.exited]);
  if (code === 0) {
    for (const line of err.split("\n")) if (line.startsWith("warn ")) console.warn(line);
    return true;
  }
  const all = `${out}${err}`.trim();
  // Of the tests, those that failed first: files that only printed something would fill the lines there are.
  // What went wrong stands before the name of the test.
  const told = all.split("\n");
  const failed = told.flatMap((line, at) =>
    line.startsWith("(fail)") ? told.slice(Math.max(0, at - 14), at + 1) : [],
  );
  const lines = [...failed, ...told];
  const more = lines.length - MOST_LINES;
  console.error(
    [`✗ ${command}`, ...lines.slice(0, MOST_LINES), ...(more > 0 ? [`… ${more} more lines`] : []), ""].join("\n"),
  );
  return false;
}

// First and alone: with an import that leaves its workspace, tsc writes its output into the other one's source.
const layered = await passes(LAYERS);
if (!layered) console.error(`– ${TYPES}: not run until the layers hold\n`);
const rest = await Promise.all(CHECKS.filter((check) => layered || check !== TYPES).map(passes));
if (!layered || rest.includes(false)) process.exit(1);
console.log(`check: all well, ${(performance.now() / 1000).toFixed(1)}s`);
