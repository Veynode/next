import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readFile } from "./file";
import { writeFile } from "./write-file";

let home: string;
let path: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "write-"));
  path = join(home, "a.ts");
});
afterEach(() => rmSync(home, { recursive: true }));

const versionOf = async (at = path) => (await readFile(at))!.version;
const canEdit = async (bytes: string | Uint8Array) => {
  writeFileSync(path, bytes);
  const file = await readFile(path);
  return file?.kind === "text" && file.edit === true;
};

test("what somebody else has written since is not written over, but told", async () => {
  writeFileSync(path, "one");
  const version = await versionOf();
  writeFileSync(path, "by the agent");
  const answer = await writeFile(path, "mine", version);
  expect(answer).toMatchObject({ kind: "changed", now: { kind: "text", text: "by the agent" } });
  expect(readFileSync(path, "utf8")).toBe("by the agent");
  // Whoever has seen that decides for their own.
  if (answer.kind !== "changed") throw new Error("It was saved");
  const saved = await writeFile(path, "mine", answer.now.version);
  expect(saved).toEqual({ kind: "saved", version: await versionOf(), bytes: 4 });
  expect(readFileSync(path, "utf8")).toBe("mine");
  expect(readdirSync(home)).toEqual(["a.ts"]);
});

test("of two that save at once only one does, and the other hears what it wrote", async () => {
  writeFileSync(path, "one");
  const version = await versionOf();
  const answers = await Promise.all([writeFile(path, "first", version), writeFile(path, "second", version)]);
  const [saved, told] = answers.toSorted((one, other) => other.kind.localeCompare(one.kind));
  expect(saved).toMatchObject({ kind: "saved" });
  expect(told).toMatchObject({ kind: "changed", now: { text: readFileSync(path, "utf8") } });
});

test("a file that is gone is only made again by whoever knows that it is", async () => {
  writeFileSync(path, "one");
  const version = await versionOf();
  rmSync(path);
  expect(await writeFile(path, "mine", version)).toMatchObject({ kind: "changed", now: { kind: "missing" } });
  expect(await writeFile(path, "mine", "missing")).toMatchObject({ kind: "saved" });
  expect(await writeFile(path, "again", "missing")).toMatchObject({ kind: "changed", now: { text: "mine" } });
});

test("the file keeps its mode, its link, how its lines end and its mark at the start", async () => {
  mkdirSync(join(home, "real"));
  const real = join(home, "real", "run.sh");
  writeFileSync(real, "\uFEFFone\r\ntwo\r\n");
  chmodSync(real, 0o755);
  symlinkSync(real, path);
  expect(await readFile(path)).toMatchObject({ text: "one\r\ntwo\r\n", edit: true });
  expect(await writeFile(path, "one\n2\n", await versionOf())).toMatchObject({ kind: "saved" });
  expect(lstatSync(path).isSymbolicLink()).toBe(true);
  expect(readlinkSync(path)).toBe(real);
  expect(readFileSync(real, "utf8")).toBe("\uFEFFone\r\n2\r\n");
  if (process.platform !== "win32") expect(statSync(real).mode & 0o777).toBe(0o755);
  expect(readdirSync(join(home, "real"))).toEqual(["run.sh"]);
});

test("a text that would come back as another one is only shown, and so is a long or a read-only one", async () => {
  expect(await canEdit("a\nb")).toBe(true);
  expect(await canEdit("a\r\nb\n")).toBe(false);
  expect(await canEdit("a\rb")).toBe(false);
  // Latin-1.
  expect(await canEdit(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe(false);
  await expect(writeFile(path, "x", await versionOf())).rejects.toThrow("cannot be changed here");
  expect(await canEdit("a".repeat(600_000))).toBe(false);
  if (process.platform === "win32" || process.getuid?.() === 0) return;
  writeFileSync(path, "one");
  chmodSync(path, 0o444);
  expect(await readFile(path)).not.toHaveProperty("edit");
  await expect(writeFile(path, "two", await versionOf())).rejects.toThrow("read-only");
  expect(readFileSync(path, "utf8")).toBe("one");
});

test("an SVG is a picture whose text can be written, and no other picture is", async () => {
  const svg = join(home, "a.svg");
  writeFileSync(svg, "<svg/>");
  expect(await readFile(svg)).toMatchObject({ kind: "picture", edit: true });
  expect(await writeFile(svg, "<svg></svg>", await versionOf(svg))).toMatchObject({ kind: "saved" });
  const png = join(home, "a.png");
  writeFileSync(png, "only letters");
  expect(await readFile(png)).not.toHaveProperty("edit");
});

test("what cannot be saved leaves the file whole and nothing beside it", async () => {
  writeFileSync(path, "one");
  await expect(writeFile(path, "a".repeat(1024 * 1024 + 1), await versionOf())).rejects.toThrow("1 MB");
  expect(readFileSync(path, "utf8")).toBe("one");
  expect(readdirSync(home)).toEqual(["a.ts"]);
});
