import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { basename, dirname, relative, resolve } from "node:path";

import { isInside, realPath } from "./file";
import { isIgnored } from "./files";

/** The files of settings that nobody shares: `.env`, `.env.local`, `.envrc`, `prod.env`, `.dev.vars`. */
const NAMES = /^\.env(?:rc|\..+)?$|^\.dev\.vars(?:\..+)?$|.\.env$/;
/** These mean something to one or another of the programs that read such files, unless they are in quotes. */
const PLAIN = /^[\w@%+=:,./-]+$/;

/** Such a file in a folder, whether it is there or not, by its path from there. Throws where a secret must not go. */
export async function envFileIn(folder: string, path: string): Promise<string> {
  const at = await realPath(resolve(folder, path));
  if (!(await isInside(at, folder))) throw new Error("The file has to be in the folder of this chat");
  if (!NAMES.test(basename(at))) throw new Error("The file has to be one like .env, .env.local, .envrc or .dev.vars");
  const about = await stat(at).catch(() => undefined);
  if (about ? !about.isFile() : !existsSync(dirname(at))) throw new Error("There is no such file or folder");
  if (!(await isIgnored(at)))
    throw new Error("Git does not ignore this file, so it could be shared: add it to .gitignore");
  return relative(await realPath(folder), at);
}

/** Puts a value in the file of settings at `path`, which `envFileIn` gave. One it has of that name is replaced. */
export async function setInEnvFile(folder: string, path: string, name: string, value: string): Promise<void> {
  if ((await envFileIn(folder, path)) !== path) throw new Error("The file is not the one it was");
  const at = resolve(folder, path);
  const before = existsSync(at) ? readFileSync(at, "utf8") : "";
  // Not beside it first, as Veynode's own files are: Git may not ignore that one, and links lead to this one.
  // direnv, whose file .envrc is, only passes on what is exported.
  const start = basename(at) === ".envrc" ? "export " : "";
  writeFileSync(at, withVariable(before, name, value, start), { mode: 0o600 });
}

/** The value of that name in such a file now, for whoever knows that it is a secret. Undefined: it cannot be read there. */
export async function readFromEnvFile(folder: string, path: string, name: string): Promise<string | undefined> {
  const at = resolve(folder, path);
  try {
    // Not a pipe, as some keepers of passwords make one: that asks the person.
    return (await stat(at)).isFile() ? variableIn(await readFile(at, "utf8"), name) : undefined;
  } catch {
    return undefined;
  }
}

/** What comes before that name in a line, and what is behind it. Of several the last one counts. */
const lineWith = (name: string) => new RegExp(`^(\\s*(?:export\\s+)?)${name}\\s*=\\s*(.*)$`);

/** What stands under this name in the text of such a file, without its quotes. */
export function variableIn(text: string, name: string): string | undefined {
  const isIt = lineWith(name);
  const value = isIt.exec(text.split(/\r?\n/).findLast((line) => isIt.test(line)) ?? "")?.[2];
  return value && (/^(["'`])(.*?)\1/.exec(value)?.[2] ?? value.replace(/\s+#.*$/, "").trim());
}

/** The text of such a file with this value under this name: where it was, or at the end after `first`. */
export function withVariable(text: string, name: string, value: string, first = ""): string {
  const end = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const isIt = lineWith(name);
  const at = lines.findLastIndex((line) => isIt.test(line));
  const [, start = first, old = ""] = isIt.exec(lines[at] ?? "") ?? [];
  const quote = /^["'`]/.exec(old)?.[0];
  if (quote !== undefined && !old.slice(1).includes(quote))
    throw new Error(`${name} has more than one line there. Take it out first`);
  const line = `${start}${name}=${quoted(value)}`;
  if (at !== -1) return lines.with(at, line).join(end);
  if (lines.at(-1) === "") lines.pop();
  return [...lines, line, ""].join(end);
}

/** So that a shell and the programs that read such files take it as it is. */
function quoted(value: string): string {
  if (PLAIN.test(value)) return value;
  if (!value.includes("'")) return `'${value}'`;
  if (!/["\\$`!]/.test(value)) return `"${value}"`;
  throw new Error("It has both kinds of quotes in it, which such a file cannot hold. Write it there yourself");
}
