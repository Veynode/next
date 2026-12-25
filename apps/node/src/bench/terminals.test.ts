import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { packOutput } from "@veynode/protocol";

import { Bench } from "../bench";
import type { TerminalClient } from "./terminal-client";
import { Terminals } from "./terminals";

const GRID = { cols: 80, rows: 24 };
const PROMPT = packOutput({ position: 2, ...GRID, answers: true, bytes: new TextEncoder().encode("$ ") });

beforeEach(() => void jest.useFakeTimers());
afterEach(() => void jest.useRealTimers());

/** Terminals whose shells print a prompt and nothing more. */
function setup(first?: string) {
  const typed: string[] = [];
  const ended: string[] = [];
  const returned: string[] = [];
  /** Whether the shell waits for a command. */
  const shell = { rests: true };
  const client = {
    get: () => ({
      isAtPrompt: () => Promise.resolve(shell.rests),
      watch: (_after: number, _grid: object, send: (output: Uint8Array) => void) => {
        setTimeout(() => send(PROMPT), 10);
        const type = (bytes: Uint8Array) => void typed.push(new TextDecoder().decode(bytes));
        return { watching: { type, ack: () => {}, resize: () => {}, leave: () => {} }, opened: Promise.resolve() };
      },
    }),
    end: (id: string) => void ended.push(id),
  } as unknown as TerminalClient;
  const bench = new Bench([], () => {});
  const main =
    first === undefined ? undefined : { id: "main", first, onChange: () => {}, onReturn: () => returned.push("main") };
  const terminals = new Terminals("/", bench, client, main);
  const show = (id: string) => {
    terminals.get(id).watch(0, GRID, () => {});
    jest.advanceTimersByTime(1000);
  };
  return { bench, terminals, typed, ended, returned, shell, show };
}

test("a command for the person is typed in once and not started, an agent's own program is started", () => {
  const { terminals, typed, show } = setup("claude\r");
  const id = terminals.add(undefined, "sudo ls");
  for (const one of ["main", terminals.add(), id, id, "main"]) show(one);
  expect(typed).toEqual(["claude\r", "sudo ls"]);
});

test("a command the person runs is started by the page that shows it, once", () => {
  const { terminals, typed, show } = setup();
  const id = terminals.add(undefined, "bun run dev");
  for (let nth = 0; nth < 2; nth++) terminals.run(id);
  expect(typed).toEqual([]);
  show(id);
  expect(() => terminals.run(id)).toThrow("already");
  expect(typed).toEqual(["bun run dev\r"]);
});

test("what a session's terminal is there for runs from behind its prompt, and is typed in anew once it has run", async () => {
  const { terminals, typed, returned, shell, show } = setup("get it");
  show("main");
  await terminals.runMain("get it");
  expect(typed).toEqual(["get it", "\r"]);
  // It runs still: Return would be an answer to what it asks.
  shell.rests = false;
  await terminals.runMain("get it");
  expect(typed).toHaveLength(2);
  shell.rests = true;
  await terminals.runMain("get it");
  expect(typed.at(-1)).toBe("get it\r");
  expect(returned).toEqual([]);
});

test("before the shell is there it is run by the page that shows it, and the person can press Return themselves", async () => {
  const early = setup("get it");
  await early.terminals.runMain("get it");
  early.show("main");
  expect(early.typed).toEqual(["get it\r"]);
  const { terminals, typed, returned } = setup("get it");
  const { watching } = terminals.get("main").watch(0, GRID, () => {});
  jest.advanceTimersByTime(1000);
  watching.type(new TextEncoder().encode("x"));
  expect(returned).toEqual([]);
  watching.type(new TextEncoder().encode("\r"));
  expect(returned).toEqual(["main"]);
  await terminals.runMain("get it");
  expect(typed.at(-1)).toBe("get it\r");
});

test("a terminal is taken back only while nobody has seen its command", () => {
  const { bench, terminals, ended, show } = setup();
  const [seen, unseen] = [terminals.add(undefined, "sudo ls"), terminals.add(undefined, "sudo ls")];
  show(seen);
  for (const id of [seen, unseen]) terminals.takeBack(id);
  expect(bench.all.map(({ id }) => id)).toEqual([seen]);
  expect(ended).toEqual([unseen]);
});
