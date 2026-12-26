import { expect, test } from "bun:test";

import { ANSWERED, CodexLine, SAID } from "./codex-line";

const at = { threadId: "thread", turnId: "turn" };
const said = (clientId: string | null, text: string) => ({
  method: "item/started",
  params: { ...at, item: { type: "userMessage", id: "item", clientId, content: [{ type: "text", text }] } },
});
const idsOf = (messages: { params?: { itemId?: string } }[]) => messages.slice(1).map(({ params }) => params?.itemId);

test("what the person writes in another window comes as well, and what the adapter has sent does not come twice", () => {
  const line = new CodexLine();
  const sent = line.toCodex({ id: 1, method: "turn/start", params: { threadId: "thread", input: [] } });
  expect(idsOf(line.toAdapter(said(sent!.params.clientUserMessageId, "Here")))).toEqual([]);
  expect(idsOf(line.toAdapter(said(null, "There")))).toEqual([`${SAID}item`]);
});

test("a question that was answered in another window is over, and a late answer to it goes nowhere", () => {
  const line = new CodexLine();
  const ask = (id: number) =>
    line.toAdapter({ id, method: "item/commandExecution/requestApproval", params: { ...at, itemId: `call ${id}` } });
  const resolved = (requestId: number) =>
    line.toAdapter({ method: "serverRequest/resolved", params: { threadId: "thread", requestId } });
  ask(7);
  ask(8);
  expect(line.toCodex({ id: 7 })).toBeDefined();
  expect(idsOf(resolved(7))).toEqual([]);
  expect(idsOf(resolved(8))).toEqual([`${ANSWERED}call 8`]);
  expect(line.toCodex({ id: 8 })).toBeUndefined();
});

test("only the turns of the adapter are its own to stop", () => {
  const line = new CodexLine();
  line.toCodex({ id: 1, method: "turn/start", params: { threadId: "thread" } });
  line.toAdapter({ id: 1, result: { turn: { id: "ours" } } });
  line.toAdapter({ method: "turn/started", params: { threadId: "thread", turn: { id: "theirs" } } });
  expect([...line.turns]).toEqual([["ours", "thread"]]);
  line.toAdapter({ method: "turn/completed", params: { threadId: "thread", turn: { id: "ours" } } });
  expect(line.turns.size).toBe(0);
});

test("a session that another window keeps open can be opened with other settings, as if it had been closed", () => {
  const closed = { method: "thread/status/changed", params: { threadId: "thread", status: { type: "notLoaded" } } };
  const openAgain = (isClosed: boolean) => {
    const line = new CodexLine();
    line.toCodex({ id: 1, method: "thread/unsubscribe", params: { threadId: "thread" } });
    line.toAdapter({ id: 1 });
    if (isClosed) line.toAdapter(closed);
    line.toCodex({ id: 2, method: "thread/resume", params: { threadId: "thread" } });
    return line.toAdapter({ id: 2 });
  };
  expect(openAgain(false)).toEqual([closed, { id: 2 }]);
  expect(openAgain(true)).toEqual([{ id: 2 }]);
});
