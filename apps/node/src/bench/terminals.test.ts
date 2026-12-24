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
  const client = {
    get: () => ({
      watch: (_after: number, _grid: object, send: (output: Uint8Array) => void) => {
        setTimeout(() => send(PROMPT), 10);
        const type = (bytes: Uint8Array) => void typed.push(new TextDecoder().decode(bytes));
        return { watching: { type, ack: () => {}, resize: () => {}, leave: () => {} }, opened: Promise.resolve() };
      },
    }),
    end: (id: string) => void ended.push(id),
  } as unknown as TerminalClient;
  const bench = new Bench([], () => {});
  const main = first === undefined ? undefined : { id: "main", first, onChange: () => {} };
  const terminals = new Terminals("/", bench, client, main);
  const show = (id: string) => {
    terminals.get(id).watch(0, GRID, () => {});
    jest.advanceTimersByTime(1000);
  };
  return { bench, terminals, typed, ended, show };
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

test("a terminal is taken back only while nobody has seen its command", () => {
  const { bench, terminals, ended, show } = setup();
  const [seen, unseen] = [terminals.add(undefined, "sudo ls"), terminals.add(undefined, "sudo ls")];
  show(seen);
  for (const id of [seen, unseen]) terminals.takeBack(id);
  expect(bench.all.map(({ id }) => id)).toEqual([seen]);
  expect(ended).toEqual([unseen]);
});
