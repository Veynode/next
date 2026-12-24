import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { commandFor, KIND, moveAll, type Place, placeOf } from "./program-place";

let root: string;
const write = (file: string, text: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const place = (program: string, link = join(root, "none")) => {
  const found = placeOf(program, join(root, "veynode"), link);
  if ("why" in found) throw new Error(found.why);
  return found;
};
const change = async (at: Place, version: string) => (await at.prepare(version)).put();

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "veynode-place-")));
});
afterEach(() => rmSync(root, { recursive: true }));

test("with install.sh the link leads to the new version, or back to the old one", async () => {
  const programs = join(root, "veynode/program");
  for (const version of ["1.0.0", "1.1.0"]) write(join(programs, version, "veynode"), version);
  const link = join(root, "vn");
  symlinkSync(join(programs, "1.0.0/veynode"), link);
  const at = place(join(programs, "1.0.0/veynode"), link);
  (await change(at, "1.1.0")).undo();
  expect(readFileSync(link, "utf8")).toBe("1.0.0");
  const placed = await change(at, "1.1.0");
  placed.keep();
  expect(readFileSync(link, "utf8")).toBe("1.1.0");
  expect(placed.program).toBe(join(programs, "1.1.0/veynode"));
  expect(readdirSync(programs)).toEqual(["1.1.0"]);
});

test("with install.ps1 the link leads to the folder of the new version, and the command names it", async () => {
  const programs = join(root, "veynode/program");
  for (const version of ["1.0.0", "1.1.0"]) write(join(programs, version, "vn.exe"), version);
  symlinkSync(join(programs, "1.0.0"), join(programs, "current"), "junction");
  const at = placeOf(join(programs, "1.0.0/vn.exe"), join(root, "veynode"), undefined, true) as Place;
  (await change(at, "1.1.0")).undo();
  expect(readFileSync(join(programs, "current/vn.exe"), "utf8")).toBe("1.0.0");
  const placed = await change(at, "1.1.0");
  placed.keep();
  expect(readFileSync(join(programs, "current/vn.exe"), "utf8")).toBe("1.1.0");
  expect(readFileSync(join(programs, "bin/vn.cmd"), "utf8")).toContain("1.1.0");
  expect(readdirSync(programs).sort()).toEqual(["1.1.0", "bin", "current"]);
});

test("on Windows a folder is moved file by file", () => {
  write(join(root, "from/a/b.txt"), "b");
  write(join(root, "from/c.txt"), "c");
  moveAll(join(root, "from"), join(root, "to"), true);
  expect(readFileSync(join(root, "to/a/b.txt"), "utf8")).toBe("b");
  expect(readdirSync(root).sort()).toEqual(["to"]);
});

test("with npm the package is another one at the same place, or the old one again", async () => {
  const modules = join(root, "lib/node_modules/@veynode");
  const cli = join(modules, "cli");
  const inner = join("node_modules/@veynode", `cli-${KIND}`, "veynode");
  const staged = join(root, "veynode/update/1.1.0");
  for (const [folder, version] of [
    [cli, "1.0.0"],
    [staged, "1.1.0"],
  ] as const) {
    write(join(folder, "package.json"), JSON.stringify({ name: "@veynode/cli", version }));
    write(join(folder, inner), version);
  }
  const program = join(cli, inner);
  const at = place(program);
  (await change(at, "1.1.0")).undo();
  expect(readFileSync(program, "utf8")).toBe("1.0.0");
  expect(readdirSync(modules)).toEqual(["cli"]);
  (await change(at, "1.1.0")).keep();
  expect(readFileSync(program, "utf8")).toBe("1.1.0");
  expect(readdirSync(modules)).toEqual(["cli"]);
  expect(existsSync(dirname(staged))).toBe(false);
});

test("what another program installed is left to that one", () => {
  const program = join(root, ".bun/install/global/node_modules/@veynode", `cli-${KIND}`, "veynode");
  write(program, "1.0.0");
  expect(placeOf(program, join(root, "veynode"))).toEqual({ why: "unknown" });
  expect(commandFor(program, "unknown", "1.1.0", root)).toBe("bun install -g @veynode/cli@1.1.0");
});
