import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Desktop } from "./desktop";

test("an engine that was missing is looked for again, and says itself why it does not start", async () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-desktop-"));
  const program = join(home, "engine");
  writeFileSync(program, "#!/bin/sh\necho 'No permission to record' >&2\nexit 1\n", { mode: 0o755 });
  let found: string | undefined;
  const desktop = new Desktop(home, () => found);
  const open = () => desktop.watch(false, { send: () => {}, closed: () => {} }).opened;
  try {
    await expect(open()).rejects.toThrow("needs screen-relay");
    found = program;
    await expect(open()).rejects.toThrow("No permission to record");
  } finally {
    await desktop.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("who controls the desktop chooses the display, and who only watches does not", async () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-desktop-"));
  const program = (name: string, code: string) => {
    writeFileSync(join(home, name), `#!${process.execPath}\n${code}`, { mode: 0o755 });
    return join(home, name);
  };
  const front = program("front", 'console.log(\'[{"id":"1","name":"Main"},{"id":"2","name":"Other"}]\')');
  // Says which display it was started for.
  const engine = program(
    "engine",
    `const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
    Bun.serve({
      hostname: "127.0.0.1",
      port: Number(arg("--port")),
      fetch: (request, server) => (server.upgrade(request) ? undefined : new Response("")),
      websocket: { open: (socket) => void socket.send(Buffer.from(arg("--output"))), message() {} },
    });`,
  );
  const desktop = new Desktop(home, () => engine, undefined, { front, hands: [] });
  const open = async (control: boolean, display?: string) => {
    const [said, closed] = [Promise.withResolvers<string>(), Promise.withResolvers<boolean>()];
    const page = { send: (text: Uint8Array) => said.resolve(new TextDecoder().decode(text)), closed: closed.resolve };
    const shown = await desktop.watch(control, page, { display }).opened;
    expect(await said.promise).toBe(shown.display!);
    return { ...shown, closed: closed.promise };
  };
  try {
    const first = await open(true);
    expect(first).toMatchObject({ display: "1", fits: true, displays: [{ name: "Main" }, { name: "Other" }] });
    expect(await open(false, "2")).toMatchObject({ display: "1" });
    expect(await open(true, "2")).toMatchObject({ display: "2", fits: false });
    // As when another page takes over: it can take it back.
    expect(await first.closed).toBe(true);
    // One that did not choose leaves it as it is, and so does one that is not there any more.
    expect(await open(true)).toMatchObject({ display: "2" });
    expect(await open(true, "3")).toMatchObject({ display: "2" });
  } finally {
    await desktop.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a display that is chosen while the engine starts for another one stays", async () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-desktop-"));
  const program = (name: string, code: string) => {
    writeFileSync(join(home, name), `#!${process.execPath}\n${code}`, { mode: 0o755 });
    return join(home, name);
  };
  const front = program("front", 'console.log(\'[{"id":"1","name":"Main"},{"id":"2","name":"Other"}]\')');
  // For the first display it never gets ready.
  const engine = program(
    "engine",
    `const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
    console.error("Starting");
    await Bun.write(${JSON.stringify(home)} + "/started-" + arg("--output"), "");
    if (arg("--output") === "1") setInterval(() => {}, 1000);
    else Bun.serve({
      hostname: "127.0.0.1",
      port: Number(arg("--port")),
      fetch: (request, server) => (server.upgrade(request) ? undefined : new Response("")),
      websocket: { message() {} },
    });`,
  );
  const desktop = new Desktop(home, () => engine, undefined, { front, hands: [] });
  let ended = false;
  const open = (display: string) =>
    desktop.watch(true, { send: () => {}, closed: () => (ended = true) }, { display }).opened;
  try {
    const first = open("1").then(
      () => "opened",
      (error: Error) => error.message,
    );
    while (!existsSync(join(home, "started-1"))) await Bun.sleep(10);
    expect(await open("2")).toMatchObject({ display: "2" });
    expect(await first).toBe("Another page has chosen another display");
    expect(desktop.isControlled).toBe(true);
    expect(ended).toBe(false);
  } finally {
    await desktop.stop();
    rmSync(home, { recursive: true, force: true });
  }
});
