import { afterEach, expect, test } from "bun:test";
import { readOutput } from "@veynode/protocol";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { TerminalClient } from "./terminal-client";

const GRID = { cols: 80, rows: 24 };
const ends: (() => void)[] = [];
afterEach(() => ends.splice(0).forEach((end) => end()));

function setup() {
  const home = mkdtempSync(join(tmpdir(), "veynode-terminals-"));
  const socket = join(home, "terminals.sock");
  const host = [process.execPath, join(import.meta.dir, "../main.ts"), "terminals"];
  // A host without its socket's folder has nobody to work for.
  ends.push(() => rmSync(home, { recursive: true, force: true }));
  const connect = () => {
    const client = new TerminalClient(home, host);
    ends.unshift(() => {
      client.keep([]);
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
  second.keep(["a"]);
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
