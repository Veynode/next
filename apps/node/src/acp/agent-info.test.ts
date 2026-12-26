import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { isWindows } from "../programs";
import { agentInfo } from "./agent-info";
import { type AgentProgram, checkAgent, codexUsesOpenAi, installAgent, lineOf, updateAgent } from "./agents";

/** An agent that runs this when it is asked whether somebody is signed in. */
const saying = (script: string): AgentProgram => ({
  id: "fake",
  name: "Fake",
  command: () => [],
  own: () => process.execPath,
  signIn: "Run `fake login`.",
  signInStatus: { args: ["-e", script], signedOut: /not logged in/i },
});

test("an agent is signed in, signed out, or does not say", async () => {
  const signedIn = async (script: string) => (await agentInfo(saying(script))).signedIn;
  expect(await signedIn("console.log('Logged in as me@example.com')")).toBe(true);
  // Codex says it on its error output.
  expect(await signedIn("console.error('Not logged in'); process.exit(1)")).toBe(false);
  expect(await signedIn("console.error('No such file'); process.exit(1)")).toBeUndefined();
});

test("an agent is typed by its name where a shell finds it, and by its path where only Veynode does", () => {
  const name = basename(process.execPath);
  expect(lineOf(name, Bun.which(name), false)).toBe(name);
  expect(lineOf("claude", "/a/.local/bin/claude", false)).toBe("/a/.local/bin/claude");
  expect(lineOf("claude", "/a b/claude", false)).toBe("'/a b/claude'");
  expect(lineOf("claude", "C:\\a\\claude.cmd", true)).toBe("& 'C:\\a\\claude.cmd'");
});

test("nobody has to be signed in where the agent works without", async () => {
  const { signInStatus, ...program } = saying("console.error('Not logged in'); process.exit(1)");
  const info = await agentInfo({ ...program, signInStatus: { ...signInStatus!, needed: () => false } });
  expect(info.signedIn).toBeUndefined();
});

test("Codex needs a sign-in only for OpenAI, also when a profile says so", () => {
  const before = process.env.CODEX_HOME;
  const home = (process.env.CODEX_HOME = mkdtempSync(join(tmpdir(), "veynode-codex-")));
  const using = (config: string) => {
    writeFileSync(join(home, "config.toml"), config);
    return codexUsesOpenAi();
  };
  try {
    expect(codexUsesOpenAi()).toBe(true);
    expect(using('model = "gpt-5"')).toBe(true);
    expect(using('model_provider = "azure"')).toBe(false);
    expect(using('profile = "local"\n[profiles.local]\nmodel_provider = "ollama"')).toBe(false);
  } finally {
    if (before === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = before;
    rmSync(home, { recursive: true });
  }
});

test("only whether there is an account leaves the node", async () => {
  const info = await agentInfo(saying("console.log('Logged in as me@example.com')"));
  expect(JSON.stringify(info)).not.toContain("me@example.com");
});

test("an agent that is not installed is not started", async () => {
  const command = () => {
    throw new Error("started");
  };
  const info = await agentInfo({ ...saying(""), command, installed: () => false });
  expect(info).toMatchObject({ id: "fake", installed: false });
});

test("an agent that is missing or too old is not started, and says so", async () => {
  const having = (version: string) => ({ ...saying(""), oldest: "2.1.10", version: async () => version });
  expect([(await agentInfo(having("2.1.9"))).tooOld, (await agentInfo(having("2.1.10"))).tooOld]).toEqual([
    true,
    undefined,
  ]);
  await expect(checkAgent({ ...saying(""), installed: () => false })).rejects.toThrow("Fake is not installed");
  await expect(checkAgent(having("2.1.9"))).rejects.toThrow("Fake 2.1.9 is too old for Veynode. Update it to 2.1.10");
  await checkAgent(having("2.1.10"));
});

test("an agent updates itself once at a time, and says why it is still too old", async () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-update-"));
  try {
    const cli = join(home, "fake");
    const runs = join(home, "runs");
    const ending = (code: number) =>
      writeFileSync(cli, `#!/bin/sh\necho "$1" >> '${runs}'\necho "Run brew upgrade"\nexit ${code}\n`, { mode: 0o755 });
    let has = "2.1.9";
    const program = { ...saying(""), own: () => cli, updateWith: "update", oldest: "2.1.10", version: async () => has };
    ending(0);
    const both = [updateAgent(program), updateAgent(program)];
    for (const one of both) await expect(one).rejects.toThrow("Fake could not be updated: Run brew upgrade");
    expect(await Bun.file(runs).text()).toBe("update\n");
    has = "2.1.10";
    await updateAgent(program);
    ending(1);
    await expect(updateAgent(program)).rejects.toThrow("Fake could not be updated");
  } finally {
    rmSync(home, { recursive: true });
  }
});

test.skipIf(isWindows)(
  "an agent is installed once its program is there, whatever the command said of itself",
  async () => {
    const home = mkdtempSync(join(tmpdir(), "veynode-install-"));
    try {
      const file = join(home, "fake");
      const getting = (install: string) => ({ ...saying(""), install, installed: () => existsSync(file) });
      // As when the first of `curl … | sh` fails: the whole says that all went well.
      await expect(installAgent(getting("(echo no line >&2; exit 6) | sh"))).rejects.toThrow(
        "Fake could not be installed: no line",
      );
      await installAgent(getting(`touch '${file}'`));
    } finally {
      rmSync(home, { recursive: true });
    }
  },
);

test("an agent that has no adapter is asked by its own name whether somebody is signed in", async () => {
  const { own: _, ...program } = saying("console.log('Error: not signed in'); process.exit(1)");
  const cli = basename(process.execPath);
  const signInStatus = { ...program.signInStatus!, signedOut: /not signed in/i };
  expect((await agentInfo({ ...program, cli, signInStatus })).signedIn).toBe(false);
});
