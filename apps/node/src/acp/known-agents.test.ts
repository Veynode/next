import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { checkAgent } from "./agents";
import { install } from "./install";
import { KnownAgents, signInFile } from "./known-agents";
import { commandOf } from "./sign-in-ways";
import { NOBODY, visit } from "./visit";

/** It is signed in once there is a file `signed-in` beside it, which its sign-in in the browser makes. */
const AGENT = `
import { agent, ndJsonStream, RequestError } from "${import.meta.resolve("@agentclientprotocol/sdk")}";
import { existsSync, writeFileSync } from "node:fs";
const file = import.meta.dir + "/signed-in";
agent({ name: "fake" })
  .onRequest("initialize", () => ({
    protocolVersion: 1,
    agentCapabilities: {},
    authMethods: [
      { id: "browser", name: "In the browser" },
      { id: "yes", name: "Says yes" },
      { id: "waits", name: "Waits for the person" },
      { id: "key", name: "Key", type: "env_var", vars: [{ name: "FAKE_KEY" }] },
      { id: "terminal", name: "In a terminal", type: "terminal", args: ["--login"], env: { HOW: "it's me" } },
    ],
  }))
  .onRequest("authenticate", ({ params }) => {
    if (params.methodId === "browser") writeFileSync(file, "");
    return params.methodId === "waits" ? new Promise(() => {}) : {};
  })
  .onRequest("session/new", () => {
    if (!existsSync(file) && process.env.FAKE_KEY !== "right") throw RequestError.authRequired();
    return { sessionId: "s" };
  })
  .connect(ndJsonStream(
    new WritableStream({ write: (chunk) => void process.stdout.write(chunk) }),
    Bun.stdin.stream(),
  ));
`;

let home: string;
let agents: KnownAgents;
let command: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "veynode-agents-"));
  writeFileSync(join(home, "agent.ts"), AGENT);
  command = `"${process.execPath}" "${join(home, "agent.ts")}"`;
  agents = new KnownAgents([], home);
});
afterEach(() => {
  agents.close();
  rmSync(home, { recursive: true, force: true });
});

const add = () => agents.add({ name: "Mine", command, env: {} });
const only = async () => (await agents.list())[0]!;

test("an agent of one's own is there from then on, and is signed in to in the browser", async () => {
  const adding = add();
  // No update of Veynode by itself meanwhile.
  expect(agents.isInstalling()).toBe(true);
  expect(await adding).toBe(false);
  expect(agents.isInstalling()).toBe(false);
  expect(new KnownAgents([], home).installed()).toMatchObject([{ name: "Mine" }]);
  const { id, signedIn } = await only();
  expect(signedIn).toBe(false);
  // One that only says so is not believed.
  await expect(agents.signIn(id, "yes", () => {})).rejects.toThrow("nobody is signed in");
  expect(await agents.signIn(id, "browser", () => {})).toBeNull();
  expect((await only()).signedIn).toBeUndefined();
});

test("a sign-in in the browser ends at once when it is stopped, or the person takes another way", async () => {
  await add();
  const { id } = await only();
  const begin = () => agents.signIn(id, "waits", () => {}).catch((error: Error) => error.message);
  await agents.signIns(id);
  const first = begin();
  // Before the agent runs.
  await Promise.resolve();
  agents.going.stop(id);
  expect(await first).toContain("was stopped");
  const second = begin();
  await Promise.resolve();
  await agents.signIn(id, "terminal", () => {});
  expect(await second).toContain("was stopped");
});

test("which agents there are is known without starting any", async () => {
  const version = mock(() => Promise.resolve("1.0"));
  agents.close();
  agents = new KnownAgents([{ id: "own", name: "Own", command: () => ["own"], signIn: "", version }], home);
  await add();
  const [own, added] = await agents.list();
  expect(own).toMatchObject({ id: "own", installed: true, version: "1.0" });
  // It was signed in to since: whoever starts it sees that.
  writeFileSync(join(home, "signed-in"), "");
  expect(await agents.list(true)).toMatchObject([
    { id: "own", installed: true },
    { id: added!.id, installed: true, signedIn: false },
  ]);
  expect(version).toHaveBeenCalledTimes(1);
});

test("a sign-in in a terminal gets the agent's own command, and its variables", async () => {
  await add();
  const line = await agents.signIn((await only()).id, "terminal", () => {});
  const file = /'(.*)'/.exec(line!)![1]!;
  const said = readFileSync(file, "utf8");
  expect(said).toContain("'--login'");
  expect(said).toContain(`'HOW=it'\\''s me'`);
});

test("what does not start is not kept", async () => {
  await expect(agents.add({ name: "Bad", command: "false", env: {} })).rejects.toThrow();
  expect(agents.installed()).toEqual([]);
});

test("a chat of one that was removed still finds it, and hears why it does not start", async () => {
  await add();
  const { id } = await only();
  const program = agents.find(id)!;
  program.keepModel?.("free");
  expect(new KnownAgents([], home).find(id)?.lastModel?.()).toBe("free");
  agents.remove(id);
  expect(agents.installed()).toEqual([]);
  expect(agents.removed()).toMatchObject([{ id, name: "Mine" }]);
  expect(readFileSync(join(home, "agents.json"), "utf8")).not.toContain("agent.ts");
  await expect(checkAgent(program)).rejects.toThrow("Mine is not installed");
  await add();
  await checkAgent(program);
});

test("one whose files cannot be deleted yet is removed all the same, and its chats are told", async () => {
  await add();
  const { id } = await only();
  const folder = join(home, "agents", id);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "in-use"), "");
  chmodSync(folder, 0o500);
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const stale: (string | undefined)[] = [];
  agents.onChange((one) => stale.push(one));
  try {
    agents.remove(id);
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    chmodSync(folder, 0o700);
    warn.mockRestore();
  }
  expect(stale).toEqual([id]);
});

test("the way to sign in from before it was in ACP is one in a terminal", () => {
  const _meta = { "terminal-auth": { command: "/bin/agent", args: ["login"] } };
  expect(commandOf({ id: "a", name: "A", _meta }, ["agent"])).toEqual({ command: ["/bin/agent", "login"], env: {} });
  expect(commandOf({ id: "a", name: "A" }, ["agent"])).toBeUndefined();
});

test("a download with something else in it is not installed", async () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-install-"));
  const server = Bun.serve({ port: 0, fetch: () => new Response("#!/bin/sh\n") });
  const file = (sha256: string, program = "./agent") =>
    install(join(folder, "1.0.0"), { kind: "file", url: server.url.href, sha256, program, args: [], env: {} });
  const right = new Bun.CryptoHasher("sha256").update("#!/bin/sh\n").digest("hex");
  try {
    await expect(file("0".repeat(64))).rejects.toThrow("not what the registry");
    await expect(file(right, "../../out")).rejects.toThrow("not in what was downloaded");
    expect(existsSync(join(folder, "1.0.0"))).toBe(false);
    await file(right);
    expect(existsSync(join(folder, "1.0.0/agent"))).toBe(true);
  } finally {
    await server.stop(true);
    rmSync(folder, { recursive: true, force: true });
  }
});

test("a zip is unpacked, and is not taken for the program", async () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-install-"));
  const zip = Buffer.from(
    "UEsDBBQAAAAAAAAAIQCsKpPYAgAAAAIAAAAFAAAAYWdlbnRoaVBLAQIUAxQAAAAAAAAAIQCsKpPYAgAAAAIAAAAFAAAAAAAAAAAAAACAAQAAAABhZ2VudFBLBQYAAAAAAQABADMAAAAlAAAAAAA=",
    "base64",
  );
  const server = Bun.serve({ port: 0, fetch: () => new Response(zip) });
  const sha256 = new Bun.CryptoHasher("sha256").update(zip).digest("hex");
  try {
    await install(join(folder, "1"), {
      kind: "file",
      url: server.url.href,
      sha256,
      program: "./agent",
      args: [],
      env: {},
    });
    expect(readFileSync(join(folder, "1/agent"), "utf8")).toBe("hi");
  } finally {
    await server.stop(true);
    rmSync(folder, { recursive: true, force: true });
  }
});

test("a package comes from a mirror at any address, and has a program when its names are all for one script", async () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-install-"));
  const about = { name: "@some/cli", version: "1.0.0", bin: { some: "run.js", other: "run.js" } };
  const tarball = await new Bun.Archive(
    { "package/package.json": JSON.stringify(about), "package/run.js": "" },
    { compress: "gzip" },
  ).bytes();
  const server = Bun.serve({
    port: 0,
    fetch: ({ url }): Response =>
      url.endsWith(".tgz")
        ? new Response(tarball)
        : !url.includes("/mirror/npm/")
          ? new Response(null, { status: 404 })
          : Response.json({
              name: about.name,
              "dist-tags": { latest: "1.0.0" },
              versions: { "1.0.0": { ...about, dist: { tarball: `${server.url.href}cli.tgz` } } },
            }),
  });
  const before = process.env.VEYNODE_REGISTRY;
  process.env.VEYNODE_REGISTRY = `${server.url.href}mirror/npm`;
  try {
    const got = await install(join(folder, "1"), {
      kind: "npm",
      name: about.name,
      version: "1.0.0",
      args: [],
      env: {},
    });
    expect(got).toMatchObject({ kind: "script", file: "node_modules/@some/cli/run.js" });
  } finally {
    if (before === undefined) delete process.env.VEYNODE_REGISTRY;
    else process.env.VEYNODE_REGISTRY = before;
    await server.stop(true);
    rmSync(folder, { recursive: true, force: true });
  }
});

test("a sign-in on Windows keeps its quotes and is no script that has to be allowed", () => {
  const { text, line } = signInFile({ KEY: "it's $x" }, ["C:/a b/agent.exe", "login"], true);
  expect(text).toBe("Set-Item -LiteralPath 'Env:KEY' -Value 'it''s $x'\n& 'C:/a b/agent.exe' 'login'\nexit\n");
  expect(line("C:/o'n/sign-in.ps1")).toContain(
    "Invoke-Expression (Get-Content -Raw -Encoding UTF8 -LiteralPath 'C:/o''n/",
  );
});

test("what an agent runs on may come only when it starts, and is then what starts it", async () => {
  let runtime = "";
  const program = {
    ...{ id: "late", name: "Late", signIn: "" },
    env: async () => {
      runtime = process.execPath;
      return {};
    },
    command: () => [runtime, join(home, "agent.ts")],
  };
  const ways = await visit(program, 20_000, NOBODY, ({ signIns }) => Promise.resolve(signIns.length));
  expect(ways).toBe(5);
});

test("a key is kept once the agent takes it, for each start and over an update, and goes with the agent", async () => {
  await add();
  const { id } = await only();
  const kept = () => readFileSync(join(home, "agents.json"), "utf8");
  await expect(agents.signIn(id, "key", () => {})).rejects.toThrow("FAKE_KEY is missing");
  await expect(agents.signIn(id, "key", () => {}, { FAKE_KEY: "wrong" })).rejects.toThrow("does not take it");
  expect(kept()).not.toContain("wrong");
  expect(await agents.signIn(id, "key", () => {}, { FAKE_KEY: "right" })).toBeNull();
  expect((await only()).signedIn).toBeUndefined();
  expect(await new KnownAgents([], home).find(id)!.env!()).toEqual({ FAKE_KEY: "right" });
  agents.remove(id);
  expect(kept()).not.toContain("FAKE_KEY");
});
