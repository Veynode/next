import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { SystemNotices } from "./system-notices";

test.skipIf(process.platform === "win32")("a press on a notification has all that leads to its chat", async () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-notices-"));
  try {
    const program = join(folder, "program");
    const says = (word: string) => {
      writeFileSync(program, `#!/bin/sh\n[ "$1" = show ] && cat > "${folder}/shown"\necho ${word}\n`);
      chmodSync(program, 0o755);
    };
    const notices = new SystemNotices({ program, command: ["vn", "notice"] }, () => Promise.reject(new Error("other")));
    const notice = { sessionId: "chat", title: 'It\'s "done"', body: "…", take: "t1" };
    says("allowed");
    await notices.show(notice);
    const { id, command } = JSON.parse(readFileSync(join(folder, "shown"), "utf8"));
    expect([id, command.slice(0, 2), JSON.parse(command[2])]).toEqual(["chat", ["vn", "notice"], notice]);
    says("denied");
    expect([await notices.status(), await notices.ask()]).toEqual(["denied", "denied"]);
    await expect(notices.show(notice)).rejects.toThrow("does not let");
  } finally {
    rmSync(folder, { recursive: true });
  }
});
