import { expect, test } from "bun:test";
import type { PermissionOption, SessionEvent, ToolCallUpdate } from "@veynode/protocol";

import { allowanceOf, askingOf, isAllowedBy, isOwnTool } from "./asking";

const options: PermissionOption[] = [
  { optionId: "always", name: "Always", kind: "allow_always" },
  { optionId: "yes", name: "Yes", kind: "allow_once" },
  { optionId: "no", name: "No", kind: "reject_once" },
];
const ask = (toolCall: Partial<ToolCallUpdate>, events: SessionEvent[] = [], offered = options) => {
  const call = { toolCallId: "t1", ...toolCall };
  return askingOf({ type: "permission", requestId: "r1", toolCall: call, options: offered }, events, 5);
};
const run = (command: string) => ask({ kind: "execute", title: "Run it", rawInput: { command } });
const answers = { allow: "yes", reject: "no" };

test("a command can be answered from a list, once and not for always", () => {
  expect(run("bun test")).toEqual({ requestId: "r1", at: 5, text: "bun test", command: answers });
});

test("only the call before may say what it is", () => {
  const update = {
    sessionUpdate: "tool_call",
    toolCallId: "t1",
    title: "ls",
    kind: "execute",
    rawInput: { command: "ls" },
  };
  const events = [{ seq: 1, at: 1, type: "update", update }] as SessionEvent[];
  expect(ask({ title: "List" }, events)).toMatchObject({ text: "ls", command: answers });
  expect(ask({ toolCallId: "t2", title: "List" }, events).command).toBeUndefined();
});

test("what a list does not show whole is not answered there", () => {
  for (const command of [`echo ${"a".repeat(400)}`, "echo\n".repeat(7) + "rm -rf /"]) {
    const { text, command: quick } = run(command);
    expect(text.endsWith("…")).toBe(true);
    expect(quick).toBeUndefined();
  }
  expect(ask({ kind: "edit", title: "Edit a.ts" })).toEqual({ requestId: "r1", at: 5, text: "Edit a.ts" });
});

test("a command that wants more than to run is not taken for one", () => {
  const title = "https network access to example.com";
  const rawInput = { command: "curl example.com", cwd: "/a", url: "https://example.com" };
  expect(ask({ kind: "execute", title, rawInput })).toEqual({ requestId: "r1", at: 5, text: title });
});

test("nor what can be allowed in two ways, or not refused", () => {
  const call = { kind: "execute" as const, rawInput: { command: "ls" } };
  expect(ask(call, [], [...options, { optionId: "other", name: "Other", kind: "allow_once" }]).command).toBeUndefined();
  expect(ask(call, [], options.slice(0, 2)).command).toBeUndefined();
});

test("the login shell of Codex is left out only where the rest is exactly what runs", () => {
  expect(run("/bin/zsh -lc 'git status'").text).toBe("git status");
  const quoted = `/bin/zsh -lc 'echo '"'"'a'"'"''`;
  expect(run(quoted).text).toBe(quoted);
});

test("a tool of Veynode's own server is not mistaken for another one", () => {
  // As Claude Code says it: the tool in the call, the server in what it asks.
  const called = (toolName: string) => {
    const update = { sessionUpdate: "tool_call", toolCallId: "t1", title: "x", _meta: { claudeCode: { toolName } } };
    return [{ seq: 1, at: 1, type: "update", update }] as SessionEvent[];
  };
  const asks = (name: string, source: string, toolCallId = "t1") => ({
    toolCallId,
    title: "veynode: hand_over",
    _meta: { claudeCode: { mcpServer: { name, source } } },
  });
  const own = called("mcp__veynode__hand_over");
  expect(isOwnTool("hand_over", asks("veynode", "dynamic"), own)).toBe(true);
  // One of the person's own settings, another server, another call, and no word of the server.
  expect(isOwnTool("hand_over", asks("veynode", "user"), own)).toBe(false);
  expect(isOwnTool("hand_over", asks("other", "dynamic"), own)).toBe(false);
  expect(isOwnTool("hand_over", asks("veynode", "dynamic", "t2"), own)).toBe(false);
  expect(isOwnTool("hand_over", { toolCallId: "t1", title: "veynode: hand_over" }, own)).toBe(false);
  for (const tool of ["mcp__veynode__close_tab", "mcp__veynode__hand_over_all", "Bash"])
    expect(isOwnTool("hand_over", asks("veynode", "dynamic"), called(tool))).toBe(false);
});

test("what holds for all runs of a task is this command, files in its folder, or one tool", () => {
  const of = (call: Partial<ToolCallUpdate>) => allowanceOf({ toolCallId: "t1", ...call }, [], "/shop")?.id;
  const edit = (...paths: string[]) => of({ kind: "edit", locations: paths.map((path) => ({ path })) });
  expect(of({ kind: "execute", rawInput: { command: "bun test" } })).toBe("run . bun test");
  expect(of({ kind: "execute", rawInput: { command: "bun test", cwd: "/else" } })).toBe("run ../else bun test");
  expect(of({ kind: "execute", rawInput: { command: "curl a.b", url: "https://a.b" } })).toBeUndefined();
  expect(edit("/shop/a.ts", "src/b.ts")).toBe("edit");
  expect(edit("/shop/a.ts", "/shop-2/b.ts")).toBeUndefined();
  expect(edit("/shop/../.zshrc")).toBeUndefined();
  expect(edit()).toBeUndefined();
  expect(of({ kind: "delete", locations: [{ path: "/shop/a.ts" }] })).toBeUndefined();
  expect(of({ _meta: { claudeCode: { toolName: "mcp__mail__send" } } })).toBe("tool mcp__mail__send");
});

test("what a task was allowed holds for the tools that were parted from it since, and for no others", () => {
  const tool = (name: string) => ({ id: `tool mcp__${name}`, text: name });
  const isAllowed = (before: string, now: string) => isAllowedBy([tool(before)], tool(now));
  expect(isAllowed("veynode__open_tab", "veynode__open_page")).toBe(true);
  expect(isAllowed("veynode__open_page", "veynode__open_tab")).toBe(false);
  expect(isAllowed("veynode__change_chats", "veynode__delete_chats")).toBe(false);
  expect(isAllowed("veynode__open_tab", "other__open_page")).toBe(false);
});
