import type { ToolCallUpdate } from "@veynode/protocol";
import { expect, test } from "bun:test";

import type { OwnServer } from "../mcp/veynode";
import { OwnCalls } from "./own-calls";

const image = { type: "image" as const, data: "AA==", mimeType: "image/jpeg" };
const text = { type: "text" as const, text: "Bike shop" };
const tool = (name: string, title: string) => ({ name, title, inputSchema: { type: "object" as const } });
const own: OwnServer = {
  name: "veynode",
  instructions: "",
  tools: [
    tool("open_tab", "Open a tab"),
    tool("screenshot_page", "Take a picture of a web page"),
    tool("show_result", "Show a result"),
    tool("use_remote_tool", "Use a tool"),
  ],
  call: async () => ({ content: [image, text] }),
};
const picture = { type: "content", content: image, _meta: { veynode: { shown: true } } };
/** As it is, and not as Markdown. */
const words = { type: "content", content: { type: "text", text: "```\nBike shop\n```" } };

test("a call of Veynode's own tool has its title, what it is about, and the picture it gave in place of where it is", async () => {
  const calls = new OwnCalls();
  const { call } = calls.of(own);
  const told = (more: object) => calls.told({ toolCallId: "a", ...more });
  expect(told({ title: "veynode: screenshot_page", status: "pending" })).toMatchObject({
    title: "Take a picture of a web page",
  });
  // Another one of them, at the same time.
  expect(calls.told({ toolCallId: "b", title: "veynode: open_tab" })).toMatchObject({ title: "Open a tab" });
  expect(calls.told({ toolCallId: "b", rawInput: { url: "http://localhost:5173/a?b" } })).toMatchObject({
    title: "Open a tab: localhost:5173",
  });
  expect(
    calls.told({ toolCallId: "c", title: "veynode: open_tab", rawInput: { app: "Notes", computer: "Mini" } }),
  ).toMatchObject({
    title: "Open a tab: Notes on Mini",
  });
  // What goes to that tool is called as what Codex has all of it in.
  const toMini = { computer: "Mini", server: "bikes", tool: "sell", arguments: { app: "Shop" }, url: "bank.example" };
  for (const rawInput of [toMini, { server: "veynode", tool: "use_remote_tool", arguments: toMini }])
    expect(calls.told({ toolCallId: "d", title: "veynode: use_remote_tool", rawInput })).toMatchObject({
      title: "Use a tool: sell of bikes on Mini",
    });
  // As it asks whether it may.
  expect(calls.told({ toolCallId: "b", title: "Open?" })).toMatchObject({ title: "Open a tab: localhost:5173" });
  await call("screenshot_page", {}, { toolCallId: "a" });
  const path = [{ type: "content", content: { type: "text", text: "[Image: source: /tmp/a.jpg]" } }];
  expect(told({ status: "completed", content: path })).toEqual({
    toolCallId: "a",
    status: "completed",
    content: [picture, words],
  } as never);
  expect(calls.told({ toolCallId: "b", status: "failed", content: [] })).toMatchObject({ content: [] });
});

test("what the agent shows is in the chat once, and the agent gets only the words", async () => {
  const link = { type: "resource_link" as const, uri: "file:///a.mp4", name: "a.mp4" };
  const calls = new OwnCalls();
  const { call } = calls.of({ ...own, call: async () => ({ content: [link, image, text] }) });
  expect(await call("show_result", {}, { toolCallId: "a" })).toEqual({ content: [text] });
  // Codex says nothing of it that the step could show.
  const said: ToolCallUpdate = { toolCallId: "a", title: "veynode: show_result", status: "completed" };
  const ended = calls.told(said);
  expect(ended.content).toEqual([words] as never);
  expect(calls.takeShown()).toEqual([link, image]);
  expect(calls.takeShown()).toEqual([]);
});

test("a picture that the agent shows is in the chat by itself, once, and not in its step", async () => {
  const calls = new OwnCalls();
  const { call } = calls.of(own);
  const ends = async (toolCallId: string, show: boolean, _meta?: object) => {
    await call("screenshot_page", { show }, { toolCallId });
    const said: ToolCallUpdate = { toolCallId, title: "veynode: screenshot_page", status: "completed" };
    return calls.told(_meta ? { ...said, _meta: { ..._meta } } : said).content;
  };
  expect(await ends("a", true)).toEqual([words] as never);
  expect(calls.takeShown()).toEqual([image]);
  expect(calls.takeShown()).toEqual([]);
  expect(await ends("b", false)).toEqual([picture, words] as never);
  expect(await ends("c", true, { claudeCode: { parentToolUseId: "t" } })).toEqual([picture, words] as never);
  expect(calls.takeShown()).toEqual([]);
});

test("a picture that an agent shows is in the chat also when nothing says which of its calls it is of", async () => {
  const calls = new OwnCalls();
  const { call } = calls.of(own);
  await call("screenshot_page", { show: false });
  expect(calls.takeShown()).toEqual([]);
  await call("screenshot_page", { show: true });
  expect(calls.takeShown()).toEqual([image]);
});

test("with Codex it is no command, and its picture is not there twice", async () => {
  const calls = new OwnCalls();
  const { call } = calls.of(own);
  const rawInput = { server: "veynode", tool: "screenshot_page", arguments: { url: "http://localhost:5173" } };
  const said = { toolCallId: "a", title: "veynode: screenshot_page", rawInput };
  const title = "Take a picture of a web page: localhost:5173";
  expect(calls.told({ ...said, kind: "execute", status: "in_progress" })).toMatchObject({ title, kind: "other" });
  await call("screenshot_page", {}, { toolCallId: "a" });
  const ended = calls.told({ ...said, status: "completed", rawOutput: { result: { content: [image, text] } } });
  expect(JSON.parse(JSON.stringify(ended))).toEqual({
    ...said,
    title,
    status: "completed",
    content: [picture, words],
  });
});

test("what is not Veynode's stays as the agent says it", () => {
  const calls = new OwnCalls();
  calls.of(own);
  for (const title of ["shop: open_tab", "veynode: unknown", "open_tab", "run veynode: open_tab"]) {
    const call = { toolCallId: title, title, kind: "execute" as const, content: [] };
    expect(calls.told(call)).toBe(call);
  }
});

test("a script of OpenCode's says what it does with Veynode's tools", () => {
  const calls = new OwnCalls();
  calls.of(own);
  const titleOf = (code: string) => calls.told({ toolCallId: "a", title: "execute", rawInput: { code } }).title;
  expect(titleOf('return await tools.veynode.open_tab({kind: "web", url: "http://localhost:5173/"})')).toBe(
    "Open a tab: localhost:5173",
  );
  expect(titleOf("await tools.veynode.open_tab({}); await tools.veynode.screenshot_page({ tab })")).toBe(
    "Open a tab, take a picture of a web page",
  );
  expect(titleOf('await tools.search({query: "tab"})')).toBe("execute");
  expect(titleOf("await tools.veynode.open_tab({}); await tools.shop.buy({})")).toBe("execute");
});

test("a picture is shown also when nobody says which step it is from", async () => {
  const calls = new OwnCalls();
  const { call } = calls.of(own);
  await call("screenshot_page", {});
  expect(calls.takeShown()).toEqual([]);
  await call("screenshot_page", { show: true });
  expect(calls.takeShown()).toEqual([image]);
});

test("a picture that the agent reads is in its step, and one of another tool is not", () => {
  const calls = new OwnCalls();
  calls.of(own);
  const content = [{ type: "content" as const, content: image }];
  calls.told({ toolCallId: "a", title: "Read a.png", kind: "read" });
  calls.told({ toolCallId: "b", title: "browser: look", kind: "other" });
  expect(calls.told({ toolCallId: "a", status: "completed", content }).content).toEqual([picture] as never);
  expect(calls.told({ toolCallId: "b", status: "completed", content }).content).toEqual(content);
});
