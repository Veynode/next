import { expect, test } from "bun:test";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { cutLog } from "./background";

test("a long log keeps its last lines, and whoever writes it goes on behind them", () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-log-"));
  const log = join(folder, "veynode.log");
  const writer = openSync(log, "a");
  writeSync(writer, "first\nsecond\nthird\n");
  cutLog(log, 100, 10);
  expect(readFileSync(log, "utf8")).toStartWith("first");
  cutLog(log, 10, 10);
  writeSync(writer, "fourth\n");
  expect(readFileSync(log, "utf8")).toBe("third\nfourth\n");
  closeSync(writer);
  rmSync(folder, { recursive: true });
});
