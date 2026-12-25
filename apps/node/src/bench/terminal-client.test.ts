import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { readOutput } from "@veynode/protocol";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Bench } from "../bench";
import { TerminalClient } from "./terminal-client";
import { Terminals } from "./terminals";

const GRID = { cols: 80, rows: 24 };
const before = process.env.SHELL ?? "/bin/bash";
// One that edits its line: nobody can see another at its prompt, such as the dash that is /bin/sh on Linux.
beforeAll(() => void (process.env.SHELL = "/bin/bash"));
afterAll(() => void (process.env.SHELL = before));
const ends: (() => void)[] = [];
afterEach(() => ends.splice(0).forEach((end) => end()));

function setup(place = "terminals.sock") {
  const home = mkdtempSync(join(tmpdir(), "veynode-terminals-"));
  const socket = join(home, place);
  const host = [process.execPath, join(import.meta.dir, "../main.ts"), "terminals"];
  // A host without its socket's folder has nobody to work for.
  ends.push(() => rmSync(home, { recursive: true, force: true }));
  const connect = () => {
    const client = new TerminalClient(home, host, place);
    ends.unshift(() => {
      void client.keep([]);
      client.close();
    });
    return client;
  };
  /** A page that shows the terminal, and says the last process its shell has told of. */
  const show = async (client: TerminalClient, id: string) => {
    let text = "";
    let heard = () => {};
    const { watching, opened } = client
      .get(id, home, () => {})
      .watch(0, GRID, (output) => {
        text += new TextDecoder().decode(readOutput(output).bytes);
        heard();
      });
    await opened;
    const pid = async (of: string, not = 0) => {
      watching.type(new TextEncoder().encode(`echo pid=${of}.\n`));
      for (;;) {
        const last = Number([...text.matchAll(/pid=(\d+)\./g)].at(-1)?.[1] ?? 0);
        if (last && last !== not) return last;
        await new Promise<void>((resolve) => (heard = resolve));
      }
    };
    return { pid, opening: () => text.split("\x1bc").length - 1 };
  };
  return { socket, connect, show };
}

test("another node finds the terminals running, and ends those that have no tab any more", async () => {
  const { socket, connect, show } = setup();
  const first = connect();
  const [kept, lost] = [await (await show(first, "a")).pid("$$"), await (await show(first, "b")).pid("$$")];
  expect(statSync(socket).mode & 0o077).toBe(0);
  first.close();
  const second = connect();
  void second.keep(["a"]);
  expect(await (await show(second, "a")).pid("$$")).toBe(kept);
  await until(() => !runs(lost));
  // Without a shell and a page there is nothing for it to do.
  second.end("a");
  second.close();
  await until(() => !runs(kept) && !existsSync(socket));
});

test("a terminal is read without starting its shell", async () => {
  const { socket, connect, show } = setup();
  const client = connect();
  const read = (id: string) => client.get(id, "/", () => {}).read();
  expect(await read("a")).toBeUndefined();
  expect(existsSync(socket)).toBe(false);
  const pid = await (await show(client, "a")).pid("$$");
  expect(await read("a")).toContain(`pid=${pid}.`);
  expect(await read("b")).toBeUndefined();
});

test("a command is started for a secret and gets it, and one that does not ask for it does not", async () => {
  const { connect } = setup();
  const bench = new Bench([], () => {});
  const terminals = new Terminals("/", bench, connect());
  const ask = `sh -c 'stty -echo; printf "Pass""word: "; read secret; stty echo; echo; echo "got: $secret"'`;
  const id = await terminals.enterInto(ask, "made-up", AbortSignal.timeout(20_000));
  for (let said = ""; !said.includes("got: [hidden]");) said = (await terminals.read(id)) ?? "";
  const over = new AbortController();
  const entered = terminals.enterInto(`echo "it be""gan"; cat`, "made-up", over.signal);
  const [, other] = bench.all.map((tab) => tab.id);
  // The tab of a command that never began would be gone.
  while (!(await terminals.read(other!))?.includes("it began")) await Bun.sleep(20);
  setTimeout(() => over.abort(), 500);
  await expect(entered).rejects.toThrow("did not ask");
  expect(await terminals.read(other!)).not.toContain("made-up");
  expect(await terminals.asks(other!)).toBeUndefined();
});

test("a command that the person runs is over when the shell has its prompt again, whatever it did to the terminal", async () => {
  const { connect } = setup();
  const terminals = new Terminals("/", new Bench([], () => {}), connect());
  // As a full-screen program has it, and longer than it takes to be asked twice.
  const id = terminals.add(undefined, `sh -c 'stty raw -echo; sleep 2; stty sane' && echo "it is"" over"`);
  terminals.run(id);
  const { watching } = terminals.get(id).watch(0, GRID, (output) => watching.ack(readOutput(output).bytes.length));
  expect(await terminals.isOver(id, () => true)).toBe(true);
  expect(await terminals.read(id)).toContain("it is over");
  expect(() => terminals.run(id)).toThrow("already");
  expect(await terminals.isOver(id, () => false)).toBe(false);
}, 20_000);

async function until(holds: () => boolean) {
  while (!holds()) await Bun.sleep(5);
}

function runs(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

test("over a port, as on Windows, only who can read the file gets in", async () => {
  const { socket, connect, show } = setup("terminals.json");
  const first = connect();
  const kept = await (await show(first, "a")).pid("$$");
  const { port } = JSON.parse(readFileSync(socket, "utf8")) as { port: number };
  expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(403);
  first.close();
  expect(await (await show(connect(), "a")).pid("$$")).toBe(kept);
});
