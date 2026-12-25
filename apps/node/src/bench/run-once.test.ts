import { afterAll, beforeAll, expect, test } from "bun:test";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";

import { runOnce } from "./run-once";

const before = process.env.SHELL ?? "/bin/sh";
beforeAll(() => void (process.env.SHELL = "/bin/sh"));
afterAll(() => void (process.env.SHELL = before));

test("a command tells what it printed and how it failed", async () => {
  const cwd = realpathSync(tmpdir());
  expect(await runOnce("pwd -P; echo no >&2; exit 3", cwd)).toEqual({
    stdout: `${cwd}\n`,
    stderr: "no\n\nExit code 3",
  });
});

test("one that does not end is stopped, and what it printed until then is kept", async () => {
  const { stdout, stderr } = await runOnce("echo here; sleep 60", tmpdir(), { ms: 500 });
  expect(stdout).toBe("here\n");
  expect(stderr).toStartWith("Stopped after");
});
