import type { Session } from "@veynode/protocol";
import { expect, test } from "bun:test";
import { tmpdir } from "node:os";

import { Consent } from "./consent";
import { type Office, officeTools } from "./letter-tools";
import { runTool } from "./tool";

function setup(answers: string[], working = 0) {
  const chat = (id: string, more: Partial<Session> = {}): Session => ({
    ...{ id, agent: "claude", cwd: tmpdir(), title: `Chat ${id}`, status: "idle", createdAt: 0, updatedAt: 0 },
    ...more,
  });
  const [did, asked, linked]: string[][] = [[], [], []];
  const state = { isAlone: false };
  const office: Office = {
    own: "own",
    list: () => [chat("own"), chat("other", { status: "running" }), chat("side", { parentSessionId: "other" })],
    agents: () => [
      { id: "claude", name: "Claude Code" },
      { id: "codex", name: "Codex" },
    ],
    begin: (agent, _, text, { model }) => `${did!.push([`begin ${agent} ${text}`, model].filter(Boolean).join(" "))}`,
    models: () => [
      { id: "small", name: "Small 5" },
      { id: "large", name: "Large 5" },
    ],
    working: () => working,
    isLinked: (id) => linked!.includes(id),
    link: (id) => void linked!.push(id),
    isAlone: () => state.isAlone,
    goOn: () => void (state.isAlone = false),
    send: (id, text) => void did!.push(`send ${id} ${text}`),
    consent: new Consent(),
    ask: (title) => {
      asked!.push(title);
      return Promise.resolve(answers.shift());
    },
  };
  const tools = officeTools(office);
  const call = async (name: string, args: Record<string, unknown>) => JSON.stringify(await runTool(tools, name, args));
  return { call, did: did!, asked: asked!, state, office };
}

test("each chat is asked for, until the person allows them all", async () => {
  const { call, did, asked } = setup(["once", "always"]);
  for (const message of ["one", "two", "three"]) await call("start_chat", { agent: "codex", message, title: "Look" });
  expect(asked).toHaveLength(2);
  expect(did).toEqual(["begin codex one", "begin codex two", "begin codex three"]);
});

test("to work without a question is asked for each time", async () => {
  const { call, did, asked } = setup(["always", "once", "no"]);
  for (const message of ["one", "two"]) await call("start_chat", { agent: "codex", message, title: "Look" });
  for (const message of ["three", "four"])
    await call("start_chat", { agent: "codex", message, title: "Do", changes: "allowed" });
  expect(asked).toHaveLength(3);
  expect(did).toEqual(["begin codex one", "begin codex two", "begin codex three"]);
});

test("a model is known by a part of its name, but not by one that several have", async () => {
  const { call, did, asked } = setup(["once"]);
  expect(await call("start_chat", { message: "one", title: "Look", model: "5" })).toContain("small (Small 5)");
  await call("start_chat", { message: "one", title: "Look", model: "Smal" });
  expect(asked).toHaveLength(1);
  expect(did).toEqual(["begin claude one small"]);
});

test("nothing begins without a yes, an agent or room for it", async () => {
  const { call, did, asked } = setup(["no"]);
  await call("start_chat", { message: "one", title: "Look" });
  await call("start_chat", { message: "one", title: "Look", agent: "nobody" });
  await setup([], 8).call("start_chat", { message: "one", title: "Look" });
  expect(asked).toHaveLength(1);
  expect(did).toEqual([]);
});

test("two chats are asked for once, and again when they went on for long", async () => {
  const { call, did, asked, state } = setup(["once", "no"]);
  await call("send_to_chat", { chat: "other", message: "one" });
  await call("send_to_chat", { chat: "other", message: "two" });
  state.isAlone = true;
  await call("send_to_chat", { chat: "other", message: "three" });
  for (const chat of ["own", "side", "gone"]) await call("send_to_chat", { chat, message: "four" });
  expect(asked).toEqual(["Write to another chat", "Let two chats go on"]);
  expect(did).toEqual(["send other one", "send other two"]);
});

test("while the person lets the agent do all, chats begin and are written to without a question", async () => {
  const { call, did, asked, state, office } = setup([]);
  office.consent.isBypassed = () => true;
  await call("start_chat", { agent: "codex", message: "one", title: "Do", changes: "allowed" });
  await call("send_to_chat", { chat: "other", message: "two" });
  state.isAlone = true;
  await call("send_to_chat", { chat: "other", message: "three" });
  expect([did, asked]).toEqual([["begin codex one", "send other two", "send other three"], []]);
});
