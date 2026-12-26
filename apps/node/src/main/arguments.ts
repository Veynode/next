import { parseArgs } from "node:util";

/** What was typed is wrong. It ends with 2. */
export class Usage extends Error {}

const flag = { type: "boolean" } as const;
const text = { type: "string" } as const;
const OPTIONS = {
  foreground: flag,
  gateway: flag,
  "no-gateway": flag,
  "gateway-port": text,
  "gateway-url": text,
  json: flag,
  follow: { ...flag, short: "f" },
  name: text,
  server: text,
  "host-only": flag,
  "no-open": flag,
  erase: flag,
  yes: { ...flag, short: "y" },
  help: { ...flag, short: "h" },
} as const;
type Option = keyof typeof OPTIONS;
export type Options = { [Name in Option]?: (typeof OPTIONS)[Name]["type"] extends "string" ? string : boolean };

const COMMANDS = {
  start: ["foreground", "gateway", "no-gateway", "gateway-port", "gateway-url"],
  stop: [],
  restart: [],
  status: ["json"],
  logs: ["follow"],
  open: [],
  desktop: [],
  login: ["name", "server", "host-only", "no-open", "yes"],
  logout: ["yes"],
  uninstall: ["erase", "yes"],
  version: [],
  help: [],
  // Not for a person: see main.ts.
  run: [],
  keep: [],
  environment: [],
  terminals: [],
  agents: [],
  codex: [],
  alone: [],
  replace: [],
  notice: [],
} satisfies Record<string, Option[]>;
type Name = keyof typeof COMMANDS;
/** The others take no words, only options. */
const WITH_WORDS: string[] = [
  "login",
  "help",
  "environment",
  "terminals",
  "agents",
  "codex",
  "alone",
  "replace",
  "notice",
] satisfies Name[];
const SHORT: Record<string, Name> = { "--version": "version", "-v": "version", "--help": "help", "-h": "help" };

export type Command = { name: Name; words: string[]; options: Options };

/** Reads what follows `vn`. Options alone are those of `start`, as `vn` alone is `vn start`. */
export function readCommand([first = "start", ...rest]: string[]): Command {
  const name = SHORT[first] ?? (first.startsWith("-") ? "start" : first);
  if (!Object.hasOwn(COMMANDS, name)) throw new Usage(`There is no command ${name}`);
  const known: Option[] = ["help", ...COMMANDS[name as Name]];
  try {
    const { values, positionals } = parseArgs({
      args: name === "start" && first !== "start" ? [first, ...rest] : rest,
      options: Object.fromEntries(known.map((option) => [option, OPTIONS[option]])),
      allowPositionals: WITH_WORDS.includes(name),
    });
    return { name: values.help ? "help" : (name as Name), words: positionals, options: values };
  } catch (error) {
    // After that it explains itself to a programmer.
    throw new Usage((error as Error).message.split(/[.\n]/)[0]);
  }
}
