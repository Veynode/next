import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { defaultConfig } from "@veynode/protocol";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ConfigStore, readConfig } from "./config";

let home: string;
let store: ConfigStore | undefined;
const open = () => (store = new ConfigStore(home));
const file = () => join(home, "config.json");

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "veynode-config-"));
});
afterEach(() => {
  store?.close();
  rmSync(home, { recursive: true });
});

test("a setting that is not right is left out and named, and the others hold", () => {
  const { terminal, problem } = readConfig(
    JSON.stringify({ theme: "Dark", terminal: { theme: "Nord", fontFamily: "Hack", fontSize: 200, fontsize: 14 } }),
  );
  expect(terminal).toEqual({ ...defaultConfig.terminal, fontFamily: "Hack" });
  expect(problem?.split("\n").map((line) => line.split(":")[0])).toEqual([
    "theme",
    "terminal.theme",
    "terminal.fontSize",
    "terminal.fontsize",
  ]);
  expect(readConfig("{").problem).toContain("Not valid JSON");
  expect(readConfig("{}")).toEqual(defaultConfig);
});

test("who switched Git off before it was a setting has it off until they say otherwise", () => {
  const old = join(home, "own-apps.json");
  writeFileSync(old, '{"git":false}');
  expect(open().get()).toEqual({ ...defaultConfig, git: false });
  writeFileSync(file(), '{"computerUse":false}');
  expect(open().get()).toEqual({ ...defaultConfig, computerUse: false, git: false });
  store!.set({ git: true });
  expect(open().get().git).toBe(true);
  expect(readFileSync(old, "utf8")).toBe('{"git":false}');
});

test("a site that is none is left out of those kept from agents and named, and the others stay closed", () => {
  const closedToAgents = ["https://Bank.example/login", "my bank", 7, "*.mail.example"];
  const { web, problem } = readConfig(JSON.stringify({ web: { closedToAgents } }));
  expect(web).toEqual({ engine: "auto", closedToAgents: ["bank.example", "mail.example"] });
  expect(problem?.split("\n").map((line) => line.split(": ").slice(0, 2))).toEqual([
    ["web.closedToAgents", '"my bank"'],
    ["web.closedToAgents", "7"],
  ]);
});

test("a change keeps what else is in the file, and the file where a link leads", () => {
  mkdirSync(join(home, "dotfiles"));
  const real = join(home, "dotfiles", "veynode.json");
  writeFileSync(real, JSON.stringify({ later: 1, terminal: { theme: "Dark", unknown: true } }));
  symlinkSync(real, file());
  open().set({ terminal: { fontSize: 15 } });
  expect(JSON.parse(readFileSync(real, "utf8"))).toEqual({
    later: 1,
    terminal: { theme: "Dark", unknown: true, fontSize: 15 },
  });
  expect(lstatSync(file()).isSymbolicLink()).toBe(true);
  expect(store!.get().terminal).toMatchObject({ theme: "Dark", fontSize: 15 });
});

test("an icon stays until it is taken away, and one that is not right is left out", () => {
  const icon = { kind: "server", color: "teal" };
  open().set({ icon });
  store!.set({ computerUse: false });
  expect(store!.get()).toMatchObject({ icon, computerUse: false });
  store!.set({ icon: null });
  expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({ computerUse: false });
  const { problem, ...right } = readConfig('{ "icon": "server" }');
  expect(right).toEqual(defaultConfig);
  expect(problem).toStartWith("icon: ");
});

test("a file with a mistake in it is not written over", () => {
  writeFileSync(file(), '{ "terminal": { "theme": "Dark", } }');
  expect(() => open().set({ terminal: { fontSize: 15 } })).toThrow("mistake");
  expect(readFileSync(file(), "utf8")).toContain("Dark");
});

test("what is written into the file by hand is heard, once", () => {
  jest.useFakeTimers();
  try {
    let heard = 0;
    open().onChange(() => heard++);
    writeFileSync(file(), '{ "terminal": { "theme": "Light" } }');
    jest.advanceTimersByTime(3000);
    expect(heard).toBe(1);
    expect(store!.get().terminal.theme).toBe("Light");
    // Not finished yet.
    writeFileSync(file(), '{ "terminal": {');
    jest.advanceTimersByTime(1000);
    expect(store!.get()).toMatchObject({ terminal: { theme: "Light" }, problem: expect.any(String) });
  } finally {
    jest.useRealTimers();
  }
});
