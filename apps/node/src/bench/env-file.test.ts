import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { envFileIn, setInEnvFile, variableIn, withVariable } from "./env-file";

let home: string;
let work: string;
beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "env-")));
  work = join(home, "work");
  mkdirSync(join(work, "app"), { recursive: true });
});
afterEach(() => rmSync(home, { recursive: true }));

test("a secret goes only into a file of settings in the folder that Git does not share", async () => {
  Bun.spawnSync(["git", "init", "-q"], { cwd: work });
  writeFileSync(join(work, ".gitignore"), ".env*\n!.env.example\n");
  writeFileSync(join(home, ".env"), "");
  symlinkSync(join(home, ".env"), join(work, ".env.out"));
  expect(await envFileIn(work, "./app/.env.local")).toBe("app/.env.local");
  for (const path of ["../.env", ".env.out", ".env.example", "app", "gone/.env", "app/index.html", join(home, ".env")])
    await expect(envFileIn(work, path)).rejects.toThrow();
  await setInEnvFile(work, "app/.env.local", "KEY", "made-up");
  expect(readFileSync(join(work, "app/.env.local"), "utf8")).toBe("KEY=made-up\n");
  expect(statSync(join(work, "app/.env.local")).mode & 0o777).toBe(0o600);
  // It leads elsewhere since the person was asked.
  symlinkSync(join(work, "app/.env.local"), join(work, ".env"));
  await expect(setInEnvFile(work, ".env", "KEY", "other")).rejects.toThrow();
});

test("a value takes the place of the one that counts, and all else stays", () => {
  const file = "# KEY=1\nexport KEY=old # it\nMY_KEY=2\r\n";
  expect(withVariable("KEY=1\nexport KEY='2'\nMY_KEY=3", "KEY", "new")).toBe("KEY=1\nexport KEY=new\nMY_KEY=3");
  expect(withVariable(file, "OTHER", "new")).toBe("# KEY=1\r\nexport KEY=old # it\r\nMY_KEY=2\r\nOTHER=new\r\n");
  expect(withVariable("A=1", "KEY", "new")).toBe("A=1\nKEY=new\n");
  expect(withVariable("export A=1\n", "KEY", "new", "export ")).toBe("export A=1\nexport KEY=new\n");
  expect(() => withVariable('KEY="one\ntwo"\n', "KEY", "new")).toThrow();
});

test("a shell reads the value as it was given, or it is not written, and no error has it", () => {
  for (const value of ["a b#c", '$HOME `ls` \\n !! "x"', "it's", "é=1"]) {
    const { stdout } = Bun.spawnSync(["sh", "-c", `${withVariable("", "KEY", value)}printf %s "$KEY"`]);
    expect(stdout.toString()).toBe(value);
    expect(variableIn(`KEY=old\r\n${withVariable("", "KEY", value, "export ")}MY_KEY=2`, "KEY")).toBe(value);
  }
  expect(variableIn("KEY=plain # it", "KEY")).toBe("plain");
  expect(() => withVariable("", "KEY", "it's $5")).toThrow(/^(?!.*\$5)/);
});
