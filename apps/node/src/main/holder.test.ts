import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { placeHolder } from "./holder";

test("an update leaves the program with the permissions as it is, until its revision rises", () => {
  const root = mkdtempSync(join(tmpdir(), "veynode-holder-"));
  const brought = join(root, "brought");
  const bring = (revision: number, bytes: string) => {
    const programs = join(brought, "Veynode Computer Use.app/Contents/MacOS");
    mkdirSync(programs, { recursive: true });
    writeFileSync(join(programs, "Veynode Computer Use"), bytes);
    writeFileSync(join(brought, "revision"), `${revision}\n`);
    const placed = placeHolder(brought, join(root, "home"), "computerUse");
    return placed && readFileSync(placed, "utf8");
  };
  try {
    expect(placeHolder(brought, join(root, "home"), "computerUse")).toBeUndefined();
    expect(bring(1, "one")).toBe("one");
    expect(bring(1, "one, built again")).toBe("one");
    expect(bring(2, "two")).toBe("two");
    expect(bring(1, "one")).toBe("two");
    rmSync(brought, { recursive: true });
    expect(placeHolder(brought, join(root, "home"), "computerUse")).toBeDefined();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
