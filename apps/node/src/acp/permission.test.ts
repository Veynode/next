import { expect, test } from "bun:test";
import { ALWAYS_FOR_TASK, type PermissionOption, type ScheduledTask, type ToolCallUpdate } from "@veynode/protocol";

import { ASKING_TOOLS } from "../mcp/veynode";
import { decide } from "./permission";

const ever: PermissionOption = { optionId: "ever", name: "Always", kind: "allow_always" };
const yes: PermissionOption = { optionId: "yes", name: "Yes", kind: "allow_once" };
const other: PermissionOption = { optionId: "other", name: "Yes, in another way", kind: "allow_once" };
const no: PermissionOption = { optionId: "no", name: "No", kind: "reject_once" };
const never: PermissionOption = { optionId: "never", name: "Never", kind: "reject_always" };
const always: PermissionOption = { optionId: ALWAYS_FOR_TASK, name: "Always for this task", kind: "allow_always" };

const command: Partial<ToolCallUpdate> = { kind: "execute", rawInput: { command: "bun test" } };
const allowance = { id: "run . bun test", text: "bun test" };
const own = (name: string, source = "dynamic"): Partial<ToolCallUpdate> => ({
  _meta: { claudeCode: { toolName: `mcp__veynode__${name}`, mcpServer: { name: "veynode", source } } },
});
const run = (changes: ScheduledTask["changes"], ...allowed: ScheduledTask["allowed"]) => ({
  task: { changes, allowed },
});

type Asker = Parameters<typeof decide>[2];
const of = (call: Partial<ToolCallUpdate>, asker: Partial<Asker> = {}, options = [ever, yes, no]) => {
  const chat = { isSideChat: false, isBypassed: false, task: undefined, folder: "/shop" };
  return decide({ toolCall: { toolCallId: "t1", ...call }, options }, [], { ...chat, ...asker });
};
/** The option Veynode chose, `cancelled`, or the ones the person is asked. */
const said = (...asked: Parameters<typeof of>) => {
  const decision = of(...asked);
  if ("offered" in decision) return decision.offered;
  return decision.outcome.outcome === "selected" ? decision.outcome.optionId : decision.outcome.outcome;
};

test("a chat asks the person with what the agent offers, and Veynode says yes only where they chose that", () => {
  expect(of(command)).toEqual({ offered: [ever, yes, no], allowance: undefined, once: yes });
  expect(said(command, { isBypassed: true })).toBe("yes");
  // A yes that would hold for longer is not the one they gave.
  expect(said(command, { isBypassed: true }, [ever, no])).toEqual([ever, no]);
});

test("which of two ways of a yes is the person's to say, whatever they allowed", () => {
  const two = [yes, other, no];
  expect(said(command, { isBypassed: true }, two)).toEqual(two);
  for (const task of [run("ask", allowance), run("allowed", allowance)])
    for (const isBypassed of [false, true])
      expect(of(command, { ...task, isBypassed }, two)).toEqual({ offered: two, allowance: undefined, once: yes });
});

test("a tool of Veynode's that asks the person itself is not asked for twice", () => {
  for (const name of ASKING_TOOLS) {
    expect(said(own(name))).toBe("yes");
    expect(said(own(name), {}, [yes, other, no])).toBe("yes");
    expect(said(own(name), {}, [ever, no])).toEqual([ever, no]);
    expect(said(own(name), run("ask"))).toBe("yes");
  }
  // Neither one that asks nothing, nor one of the same name from the person's settings.
  expect(said(own("open_page"))).toEqual([ever, yes, no]);
  expect(said(own("delete_chats", "user"))).toEqual([ever, yes, no]);
});

test("a side chat gets no yes by itself, and never begins with the work", () => {
  const isSideChat = true;
  for (const isBypassed of [false, true]) {
    expect(said({ kind: "switch_mode" }, { isSideChat, isBypassed })).toBe("cancelled");
    expect(said(command, { isSideChat, isBypassed })).toEqual([ever, yes, no]);
    for (const name of ASKING_TOOLS) expect(said(own(name), { isSideChat, isBypassed })).toEqual([ever, yes, no]);
  }
  expect(said({ kind: "switch_mode" })).toEqual([ever, yes, no]);
  expect(said({ kind: "switch_mode" }, { isBypassed: true })).toBe("yes");
});

test("a run that only reads gets a no without a question, whatever its task was allowed", () => {
  const reads = run("never", allowance);
  expect(said(command, reads)).toBe("no");
  expect(said(command, reads, [ever, yes, other, never, no])).toBe("no");
  // A no that would hold for longer is not for Veynode to say.
  expect(said(command, reads, [ever, yes, never])).toBe("cancelled");
});

test("a run that only reads may use the tools that ask the person, but not those that delete, remove or stop something", () => {
  const ending = ["delete_chats", "remove_server", "stop_running"];
  for (const name of ASKING_TOOLS) expect(said(own(name), run("never"))).toBe(ending.includes(name) ? "no" : "yes");
  expect(said(own("delete_chats"), run("never"), [yes, other])).toBe("cancelled");
});

test("a run whose task the person lets only read stays so, also when it began without questions", () => {
  expect(said(command, { ...run("never"), isBypassed: true })).toBe("no");
  expect(said(command, { ...run("never"), isBypassed: true }, [yes, other, no])).toBe("no");
  expect(said(own("delete_chats"), { ...run("never"), isBypassed: true })).toBe("no");
  expect(said(command, { ...run("ask"), isBypassed: true })).toBe("yes");
});

test("a run that asks is not asked again for what its task was allowed, and for nothing else", () => {
  expect(said(command, run("ask", allowance))).toBe("yes");
  const more = { ...command, rawInput: { command: "bun test; rm -rf ." } };
  expect(said(more, run("ask", allowance))).toEqual([yes, no, always]);
  const elsewhere = { ...command, rawInput: { command: "bun test", cwd: "/else" } };
  expect(said(elsewhere, run("ask", allowance))).toEqual([yes, no, always]);
  expect(said(command, run("ask", allowance), [ever, no])).toEqual([no]);
});

test("a run that may change things is not asked", () => {
  expect(said(command, run("allowed"))).toBe("yes");
  expect(said({ kind: "fetch" }, run("allowed"))).toBe("yes");
  expect(said(command, run("allowed"), [ever, no])).toEqual([no]);
});

test("a run offers an always for its task in place of the agent's, where it can say what for", () => {
  expect(of(command, run("ask"))).toEqual({ offered: [yes, no, always], allowance, once: yes });
  expect(of({ kind: "fetch" }, run("ask"))).toEqual({ offered: [yes, no], allowance: undefined, once: yes });
  expect(of(command, run("ask"), [ever, no])).toEqual({ offered: [no], allowance: undefined, once: undefined });
});
