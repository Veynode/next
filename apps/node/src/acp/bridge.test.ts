import type { AnyMessage } from "@agentclientprotocol/sdk";
import { expect, test } from "bun:test";

import { bridged } from "./bridge";

/** An agent that says what it can do, and echoes every other request. */
async function talk(agentCapabilities: object, quota: () => Promise<{ pools: [] }>) {
  const { writable, readable } = new TransformStream<AnyMessage, AnyMessage>({
    transform(message, controller) {
      const { id = null, method } = message as { id?: number; method: string };
      const result = method === "initialize" ? { protocolVersion: 1, agentCapabilities } : { heard: method };
      controller.enqueue({ jsonrpc: "2.0", id, result });
    },
  });
  const stream = bridged({ writable, readable }, { quota });
  const [writer, reader] = [stream.writable.getWriter(), stream.readable.getReader()];
  const ask = async (id: number, method: string) => {
    void writer.write({ jsonrpc: "2.0", id, method, params: {} });
    return (await reader.read()).value;
  };
  return {
    opened: await ask(0, "initialize"),
    other: await ask(1, "session/new"),
    quota: await ask(2, "quota/status"),
  };
}

test("a bridge says and answers what the agent does not, and the rest goes to the agent", async () => {
  const said = await talk({ loadSession: true }, async () => ({ pools: [] }));
  expect(said.opened).toMatchObject({ result: { agentCapabilities: { loadSession: true, quota: {} } } });
  expect(said.other).toMatchObject({ id: 1, result: { heard: "session/new" } });
  expect(said.quota).toEqual({ jsonrpc: "2.0", id: 2, result: { pools: [] } });
});

test("what goes wrong in a bridge is the answer to the request", async () => {
  const said = await talk({}, () => Promise.reject(new Error("Not signed in")));
  expect(said.quota).toMatchObject({ id: 2, error: { message: "Not signed in" } });
});

test("an agent that has come to answer itself is asked itself", async () => {
  const said = await talk({ quota: {} }, () => Promise.reject(new Error("The bridge was asked")));
  expect(said.quota).toMatchObject({ id: 2, result: { heard: "quota/status" } });
});
