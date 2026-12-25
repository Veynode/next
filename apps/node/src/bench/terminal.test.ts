import { afterEach, expect, test } from "bun:test";
import type { TerminalOutput } from "@veynode/protocol";
import { mkdtempSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Terminal } from "./terminal";

const running: Terminal[] = [];
afterEach(() => running.splice(0).forEach((terminal) => terminal.end()));

function start(onEnd = () => {}, command = ["/bin/sh"], shortest?: number, folder = tmpdir()) {
  const terminal = new Terminal(folder, onEnd, command, shortest);
  running.push(terminal);
  return terminal;
}

/** A page that shows it, and deals with what it gets at once unless it is `slow`. */
function page(terminal: Terminal, { after = 0, cols = 80, rows = 24, slow = false } = {}) {
  const got: TerminalOutput[] = [];
  let heard = () => {};
  const watching = terminal.watch(after, { cols, rows }, (output) => {
    got.push({ ...output, bytes: output.bytes.slice() });
    if (!slow && output.bytes.length > 0) queueMicrotask(() => watching.ack(output.bytes.length));
    heard();
  });
  const text = () => Buffer.concat(got.map(({ bytes }) => bytes)).toString();
  return {
    ...watching,
    got,
    text,
    type: (words: string) => watching.type(new TextEncoder().encode(words)),
    async until(holds: () => boolean) {
      while (!holds()) await new Promise<void>((resolve) => (heard = resolve));
    },
  };
}

test("a page that comes back goes on where it was, and a new one sees what there was", async () => {
  const terminal = start();
  const first = page(terminal);
  first.type("echo o''ne\n");
  await first.until(() => first.text().includes("one"));
  first.leave();
  const between = page(terminal);
  between.type("echo t''wo\n");
  await between.until(() => between.text().includes("two"));
  const back = page(terminal, { after: first.got.at(-1)!.position });
  await back.until(() => back.text().includes("two"));
  expect(back.text()).not.toContain("\x1bc");
  expect(back.text()).not.toContain("one");
  const other = page(terminal);
  await other.until(() => other.text().includes("two"));
  expect(other.text().startsWith("\x1bc")).toBe(true);
  expect(other.text()).toContain("one");
  // Its programs had their answers when that was printed.
  expect(other.got.some(({ answers }) => answers)).toBe(false);
});

test("a page gets what was printed with the size it was printed in, and the size of now at the end", async () => {
  const terminal = start();
  const first = page(terminal, { cols: 40 });
  first.type("echo nar''row\n");
  await first.until(() => first.text().includes("narrow"));
  first.resize({ cols: 90, rows: 24 });
  first.type("echo wi''de\n");
  await first.until(() => first.text().includes("wide"));
  first.resize({ cols: 100, rows: 24 });
  const other = page(terminal, { cols: 100 });
  await other.until(() => other.got.at(-1)!.cols === 100);
  const sizeOf = (word: string) => other.got.find(({ bytes }) => Buffer.from(bytes).includes(word))!.cols;
  expect([sizeOf("narrow"), sizeOf("wide")]).toEqual([40, 90]);
});

test("it is as large as where it was typed in last, and that page alone answers its programs", async () => {
  const terminal = start();
  const wide = page(terminal, { cols: 120, rows: 40 });
  const phone = page(terminal, { cols: 45, rows: 30 });
  expect(phone.got.at(-1)).toMatchObject({ cols: 120, rows: 40 });
  wide.type("stty size\n");
  await wide.until(() => wide.text().includes("40 120"));
  phone.type("stty size\n");
  await phone.until(() => phone.text().includes("30 45"));
  await wide.until(() => wide.text().includes("30 45"));
  expect(wide.got.at(-1)).toMatchObject({ cols: 45, rows: 30, answers: false });
  expect(phone.got.at(-1)).toMatchObject({ answers: true });
  phone.leave();
  expect(wide.got.at(-1)).toMatchObject({ cols: 120, rows: 40, answers: true });
  const same = page(terminal, { cols: 120, rows: 40 });
  expect(same.got.at(-1)).toMatchObject({ answers: false });
  same.type(" ");
  // Of one size, they still hear which of them it is.
  expect([wide, same].map(({ got }) => got.findLast(({ bytes }) => bytes.length === 0)?.answers)).toEqual([
    false,
    true,
  ]);
});

test("a slow page is not flooded, and then sees the end", async () => {
  const terminal = start();
  const fast = page(terminal);
  const slow = page(terminal, { slow: true });
  fast.type("head -c 3000000 /dev/zero | tr '\\0' 'x' | fold -w 99; echo do''ne\n");
  await fast.until(() => fast.text().includes("done"));
  const sent = slow.got.reduce((sum, { bytes }) => sum + bytes.length, 0);
  expect(sent).toBeLessThan(400_000);
  slow.ack(sent);
  await slow.until(() => slow.text().includes("\x1bc") && slow.got.length > 3);
  expect(slow.got.at(-1)!.position).toBeGreaterThan(fast.got.at(-1)!.position - 1_100_000);
});

test("a full-screen program draws again for a page that missed the start of its picture", async () => {
  const terminal = start(() => {}, [
    "/bin/sh",
    "-c",
    `trap 'echo drawn' WINCH; printf '\\033[?1049h'
    head -c 3000000 /dev/zero | tr '\\0' x | fold -w 99; echo done; while :; do sleep 0.05; done`,
  ]);
  const first = page(terminal);
  await first.until(() => first.text().includes("done"));
  expect(first.text()).not.toContain("drawn");
  const late = page(terminal);
  await late.until(() => late.text().includes("drawn"));
  expect(late.text().startsWith("\x1bc\x1b[?1049h")).toBe(true);
});

test("a shell that ends at once says so, and another starts when it is asked for", async () => {
  let ended = () => {};
  const over = new Promise<void>((resolve) => (ended = resolve));
  const terminal = start(() => ended());
  const watcher = page(terminal);
  watcher.type("echo o''ld; exit\n");
  await over;
  await watcher.until(() => watcher.text().includes("old"));
  terminal.restart();
  watcher.type("echo n''ew\n");
  await watcher.until(() => watcher.text().includes("new"));
  const last = watcher.text().split("\x1bc").at(-1)!;
  expect(last).toContain("new");
  expect(last).not.toContain("old");
});

test("a shell starts in the home folder when its own is gone", async () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-gone-"));
  rmdirSync(folder);
  const watcher = page(start(undefined, ["/bin/sh", "-c", 'cd; echo "$OLDPWD=$PWD"; read line'], undefined, folder));
  await watcher.until(() => watcher.text().includes("\n"));
  const [before, home] = watcher.text().replace("\x1bc", "").trim().split("=");
  expect(before).toBe(home!);
});

test("when a shell ends another starts by itself, for the page that shows it or the next one", async () => {
  let ends = 0;
  const terminal = start(() => ends++, ["/bin/sh", "-c", "echo pid=$$; read line"], 0);
  const pidIn = (text: string) => Number([...text.matchAll(/pid=(\d+)\r/g)].at(-1)?.[1] ?? 0);
  const first = page(terminal);
  await first.until(() => pidIn(first.text()) > 0);
  const one = pidIn(first.text());
  first.type("\n");
  await first.until(() => pidIn(first.text()) !== one);
  const two = pidIn(first.text());
  first.leave();
  process.kill(two, "SIGKILL");
  const next = page(terminal);
  await next.until(() => ![0, two].includes(pidIn(next.text())));
  expect(ends).toBe(0);
});

test("a secret is typed only for what asked for it, and is not read again", async () => {
  const program = `printf 'Name: '; read name; stty -echo; printf 'Password: '; read secret; stty echo; echo "got $secret"; cat`;
  const terminal = start(undefined, ["/bin/sh", "-c", program]);
  const shown = page(terminal);
  await shown.until(() => shown.text().includes("Name: "));
  expect(terminal.asksAt).toBeUndefined();
  shown.type("me\n");
  await shown.until(() => shown.text().includes("Password: "));
  const askedAt = terminal.asksAt!;
  expect(askedAt).toBeNumber();
  expect(terminal.enter("made-up", askedAt - 1)).toBe(false);
  expect(terminal.enter("made-up", askedAt)).toBe(true);
  await shown.until(() => shown.text().includes("got made-up"));
  expect(terminal.enter("made-up", askedAt)).toBe(false);
  expect(terminal.read()).toContain("got [hidden]");
  expect(terminal.read()).not.toContain("made-up");
});

test("a shell or an editor that prints itself what is typed does not ask for a secret, but sudo with its stars does", async () => {
  const ask = async (prompt: string) => {
    const terminal = start(undefined, ["/bin/sh", "-c", `stty -echo -icanon; printf '${prompt}'; cat >/dev/null`]);
    const shown = page(terminal);
    await shown.until(() => shown.text().includes(prompt));
    return terminal.asksAt;
  };
  expect(await ask("$ ")).toBeUndefined();
  expect(await ask("[sudo] password for me: ")).toBeNumber();
});
