import type { AnyMessage } from "@agentclientprotocol/sdk";
import { expect, test } from "bun:test";

import { Wire, type WireState } from "./wire";

/** A node with an agent: `says` is the agent, `sends` the library above. What either got is in the lists. */
function connect(held?: WireState) {
  const toAgent: AnyMessage[] = [];
  const toNode: AnyMessage[] = [];
  let agent!: ReadableStreamDefaultController<AnyMessage>;
  const readable = new ReadableStream<AnyMessage>({ start: (controller) => void (agent = controller) });
  const wire = new Wire({ readable, writable: new WritableStream({ write: (m) => void toAgent.push(m) }) }, held);
  void wire.stream.readable.pipeTo(new WritableStream({ write: (message) => void toNode.push(message) }));
  const writer = wire.stream.writable.getWriter();
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const sends = async (message: object) => (await writer.write({ jsonrpc: "2.0", ...message } as AnyMessage), settle());
  const says = async (message: object) => (agent.enqueue({ jsonrpc: "2.0", ...message } as AnyMessage), settle());
  return { wire, toAgent, toNode, sends, says, settle };
}

test("the next node goes on where the last one was: numbers, answers and questions", async () => {
  const one = connect();
  await one.sends({ id: 0, method: "initialize" });
  await one.says({ id: 0, result: { ready: true } });
  await one.sends({ id: 1, method: "session/prompt" });
  const question = { jsonrpc: "2.0", id: "q", method: "session/request_permission", params: {} };
  await one.says(question);
  await one.says({ id: "answered", method: "session/request_permission", params: {} });
  await one.sends({ id: "answered", result: {} });
  // A tool of the node's own that runs may have done its work or not: it is not done twice.
  await one.says({ id: "call", method: "mcp/message", params: { method: "tools/call" } });
  one.wire.hold();
  await one.says({ method: "session/update", params: { said: "late" } });
  expect(one.toNode).not.toContainEqual(expect.objectContaining({ method: "session/update" }));

  const two = connect(JSON.parse(JSON.stringify(one.wire.state)) as WireState);
  await two.sends({ id: 0, method: "initialize" });
  expect([two.toNode, two.toAgent]).toEqual([[{ jsonrpc: "2.0", id: 0, result: { ready: true } }], []]);
  const turn = two.wire.answerTo("session/prompt");
  two.wire.replay();
  await two.settle();
  expect(two.toNode.slice(1)).toMatchObject([question, { method: "session/update" }]);
  expect(two.toAgent).toMatchObject([{ id: "call", result: { result: { isError: true } } }]);
  await two.sends({ id: 1, method: "session/set_mode" });
  expect(two.toAgent.at(-1)).toMatchObject({ id: 3 });
  await two.says({ id: 3, result: "set" });
  expect(two.toNode.at(-1)).toMatchObject({ id: 1, result: "set" });
  await two.says({ id: 1, result: { stopReason: "end_turn" } });
  expect(await turn).toEqual({ stopReason: "end_turn" });
  expect(two.wire.state!.pending).toEqual([]);
});

test("the next node hears that Codex works on its goal", async () => {
  const one = connect();
  await one.sends({ id: 0, method: "initialize" });
  await one.says({ id: 0, result: {} });
  const says = (_meta: object) => ({
    jsonrpc: "2.0",
    method: "session/update",
    params: { sessionId: "s", update: { sessionUpdate: "session_info_update", _meta } },
  });
  const goal = says({ jetbrains: { air: { goal: { status: "active" } } } });
  const works = says({ codex: { threadStatus: { type: "active" } } });
  for (const message of [goal, says({ codex: { threadStatus: { type: "idle" } } }), works]) await one.says(message);
  one.wire.hold();
  expect(one.wire.state!.told).toEqual([goal, works] as AnyMessage[]);
});
