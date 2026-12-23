/**
 * Runs a program from its source and starts it again when that changes: `bun scripts/watch.ts <file> <argument>...`,
 * from its workspace. Each time as a new process. `bun --watch` keeps the process and leaves its files open at every
 * change, and with more than 10240 of them macOS starts no other program from it (EBADF).
 */
import { watch } from "node:fs";
import { join } from "node:path";

/** One that has not ended by itself by then is killed. */
const END_MS = 5000;
/** An editor or Git writes several files at once. */
const QUIET_MS = 100;

const command = [process.execPath, ...process.argv.slice(2)];
const { dependencies = {} } = (await Bun.file("package.json").json()) as { dependencies?: Record<string, string> };
const own = Object.keys(dependencies).filter((name) => dependencies[name]!.startsWith("workspace:"));

const start = () => Bun.spawn(command, { stdio: ["inherit", "inherit", "inherit"] });
let program = start();

async function end(): Promise<void> {
  program.kill("SIGTERM");
  const late = setTimeout(() => program.kill("SIGKILL"), END_MS);
  await program.exited;
  clearTimeout(late);
}

let leaving = false;
let restarting = false;
let changed = false;
async function restart(): Promise<void> {
  changed = true;
  if (restarting) return;
  restarting = true;
  while (changed && !leaving) {
    changed = false;
    await end();
    if (!leaving) program = start();
  }
  restarting = false;
}

let quiet: Timer | undefined;
for (const folder of ["src", ...own.map((name) => join("node_modules", name, "src"))])
  watch(folder, { recursive: true }, (_, file) => {
    if (!file || !/\.(ts|json)$/.test(file) || file.endsWith(".test.ts")) return;
    clearTimeout(quiet);
    quiet = setTimeout(() => void restart(), QUIET_MS);
  });

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.on(signal, () => {
    leaving = true;
    void end().then(() => process.exit(0));
  });
