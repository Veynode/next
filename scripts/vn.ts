#!/usr/bin/env node
/** The command `vn` where npm installed it: starts the program that came with the package for this kind of computer. */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const isWindows = process.platform === "win32";
const kind = `${process.platform}-${process.arch}`;

function programOf(): string {
  try {
    return join(
      dirname(createRequire(import.meta.url).resolve(`@veynode/cli-${kind}/package.json`)),
      isWindows ? "veynode.exe" : "veynode",
    );
  } catch {
    console.error(`There is no Veynode for ${kind} yet, or it was installed without its optional dependencies`);
    return process.exit(1);
  }
}

const program = programOf();
const itself = dirname(fileURLToPath(import.meta.url));
// npm puts the one into the other, and then the program finds the code by itself, also when the system starts it.
const isInside = resolve(dirname(program), "../../..") === itself;
const args = [...(isInside ? [] : ["--code", join(itself, "code/main.js")]), ...process.argv.slice(2)];
// It takes the place of this one, so that no Node stays beside it. Node 22.15 is the first that can, but
// not on Windows.
if (!isWindows) process.execve?.(program, [program, ...args]);
const child = spawn(program, args, { stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
