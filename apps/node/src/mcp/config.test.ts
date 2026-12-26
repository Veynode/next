import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { McpConfigStore, wordsOf } from "./config";

test("a sign-in is in a file of its own, also one that an older Veynode kept with the server", () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-config-"));
  try {
    const read = (name: string) => readFileSync(join(home, name), "utf8");
    const signIn = { tokens: { access_token: "access-1", refresh_token: "refresh-1", token_type: "bearer" } };
    const mail = { url: "https://a.test/mcp", headers: {} };
    writeFileSync(join(home, "mcp-servers.json"), JSON.stringify({ mail: { ...mail, signIn } }));
    const store = new McpConfigStore(home);
    expect(JSON.parse(read("mcp-servers.json"))).toEqual({ mail });
    expect(store.all().mail?.signIn).toEqual(signIn);
    expect(store.secrets).toEqual(["access-1", "refresh-1"]);

    store.change("mail", { signIn: { tokens: { ...signIn.tokens, access_token: "access-2" } } });
    expect(read("mcp-servers.json")).not.toContain("access");
    const after = new McpConfigStore(home);
    expect(after.all().mail?.signIn?.tokens?.access_token).toBe("access-2");
    after.set("mail", null);
    expect(read("mcp-sign-ins.json")).toBe("{}");
    expect(after.secrets).toEqual([]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a command is parted as a shell would part it", () => {
  expect(wordsOf("npx -y @scope/server --port 80")).toEqual(["npx", "-y", "@scope/server", "--port", "80"]);
  expect(wordsOf(`node "/My Files/a.js" 'it is' --name="two words" a\\ b ""`)).toEqual([
    "node",
    "/My Files/a.js",
    "it is",
    "--name=two words",
    "a b",
    "",
  ]);
  // No shell reads it.
  expect(wordsOf("run $HOME ; rm | cat")).toEqual(["run", "$HOME", ";", "rm", "|", "cat"]);
  const path = String.raw`C:\tools\new.exe "C:\\My Files\\a.js" 'C:\it is'`;
  expect(wordsOf(path, true)).toEqual([
    String.raw`C:\tools\new.exe`,
    String.raw`C:\My Files\a.js`,
    String.raw`C:\it is`,
  ]);
});
