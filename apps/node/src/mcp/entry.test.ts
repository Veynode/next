import { expect, test } from "bun:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

import { McpEntry } from "./entry";
import type { OwnServer } from "./veynode";

const own: OwnServer = {
  name: "veynode",
  instructions: "You work in Veynode",
  tools: [{ name: "list_tabs", inputSchema: { type: "object" } }],
  call: (name, args) => Promise.resolve({ content: [{ type: "text", text: name + JSON.stringify(args) }] }),
};

test("an agent speaks to it with its key, in the old way and the new, until its session ends", async () => {
  const entry = new McpEntry();
  const { declaration, close } = entry.open(own);
  if (!("url" in declaration)) throw new Error("Not over HTTP");
  const headers = Object.fromEntries(declaration.headers.map(({ name, value }) => [name, value]));
  const ask = (more: RequestInit) => entry.answer(new Request("http://127.0.0.1/mcp", more));
  for (const mode of ["auto", "legacy"] as const) {
    const client = new Client({ name: "agent", version: "1" }, { versionNegotiation: { mode } });
    const fetch = (url: string | URL, init?: RequestInit) => entry.answer(new Request(url, init));
    await client.connect(
      new StreamableHTTPClientTransport(new URL("http://127.0.0.1/mcp"), { fetch, requestInit: { headers } }),
    );
    expect(client.getInstructions()).toBe(own.instructions);
    expect((await client.listTools()).tools.map(({ name }) => name)).toEqual(["list_tabs"]);
    const { content } = await client.callTool({ name: "list_tabs", arguments: { a: 1 } });
    expect(content).toEqual([{ type: "text", text: 'list_tabs{"a":1}' }]);
    await client.close();
  }
  expect((await ask({ method: "POST" })).status).toBe(401);
  // A page in a browser, whatever it knows.
  expect((await ask({ method: "POST", headers: { ...headers, origin: "http://127.0.0.1:5330" } })).status).toBe(403);
  close();
  expect((await ask({ method: "POST", headers })).status).toBe(401);
});
