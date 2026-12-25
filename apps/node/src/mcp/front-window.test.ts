import type { WindowSaid } from "@veynode/protocol";
import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { FrontWindow } from "./front-window";

/** Stands for agent-desktop: a picture is quick, and what is in a window is not known there. */
const HANDS = `const [command, , path] = process.argv.slice(2);
if (command === "list-windows")
  console.log(JSON.stringify({ ok: true, data: [{ id: "w-6", app_name: "Mail", pid: 3 }, { id: "w-7", app_name: "Notes", pid: 2, is_focused: true, bounds: { x: -9, y: 20, width: 800, height: 600 } }] }));
else if (command === "screenshot") {
  await Bun.write(path, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  console.log(JSON.stringify({ ok: true, data: {} }));
} else if (process.argv.includes("--window-id=w-7"))
  console.log(JSON.stringify({ ok: true, data: { app: "Notes", tree: { ref_id: "@e1", role: "text", name: "Milk" } } }));
else console.log(JSON.stringify({ ok: false, error: { code: "PERM_DENIED" } }));
`;

test("the window in front is sent as a picture, then with its words, and Veynode's own is not", async () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-shots-"));
  try {
    const hands = join(folder, "hands.ts");
    writeFileSync(hands, HANDS);
    chmodSync(hands, 0o700);
    const said: WindowSaid[] = [];
    const shots = new FrontWindow({
      program: undefined,
      hands: [process.execPath, hands],
      windowPid: () => 1,
      say: async (one) => void said.push(one),
    });
    await shots.take({ pid: 1, app: "Veynode" });
    expect(said).toEqual([]);

    // The second press comes before the first is done.
    await Promise.all([1, 2].map(() => shots.take({ pid: 2, app: "Notes" })));
    expect(said).toMatchObject([
      { command: "shot-begins", at: { x: -9, y: 20, width: 800, height: 600 } },
      { command: "shot", app: "Notes", picture: { data: expect.any(String) } },
      { command: "shot-text", text: 'Notes\ntext "Milk"' },
    ]);

    await shots.take({ pid: 3, app: "Mail" });
    expect(said.at(-1)).toMatchObject({ command: "shot-text", text: undefined });
    // Where nothing can fly it is only sent.
    said.length = 0;
    await shots.take({ pid: 2, app: "Notes", isFlat: true });
    expect(said).toMatchObject([{ command: "shot" }, { command: "shot-text" }]);
    // What the program that hears the keys says of the place is closer.
    said.length = 0;
    const at = { x: -2, y: 20, width: 786, height: 593 };
    await shots.take({ pid: 2, app: "Notes", at });
    expect(said[0]).toMatchObject({ command: "shot-begins", at });
    await shots.take({ pid: 4, app: "Finder" });
    expect(said.at(-1)).toMatchObject({ command: "shot", problem: "Finder shows no window" });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
