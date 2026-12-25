import type { FoundChat, SearchedUpTo, Session, SessionEntry } from "@veynode/protocol";
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { searchChats, typedIn } from "./search";

const home = mkdtempSync(join(tmpdir(), "search-"));
afterAll(() => rmSync(home, { recursive: true, force: true }));
const logOf = (id: string) => join(home, id);

const asked = (text: string): SessionEntry => ({ type: "prompt", content: [{ type: "text", text }] });
const said = (text: string, messageId?: string, parent?: string): SessionEntry => ({
  type: "update",
  update: {
    sessionUpdate: "agent_message_chunk",
    content: { type: "text", text },
    ...(messageId && { messageId }),
    ...(parent && { _meta: { claudeCode: { parentToolUseId: parent } } }),
  },
});
const did = (text: string): SessionEntry => ({
  type: "update",
  update: {
    sessionUpdate: "tool_call",
    toolCallId: text,
    title: text,
    content: [{ type: "content", content: { type: "text", text } }],
  },
});

/** Later ones were used later. */
function chat(id: string, entries: SessionEntry[], about: Partial<Session> = {}): Session {
  const lines = entries.map((entry, i) => JSON.stringify({ seq: i + 1, at: 1000 + i, ...entry }));
  // The last line is one that a crash cut short.
  writeFileSync(logOf(id), [...lines, '{"seq":99,"type":"prompt","content":[{"type":"te'].join("\n"));
  const times = { createdAt: 0, updatedAt: id.charCodeAt(0) };
  return { id, title: id, cwd: "/Users/me/shop", agent: "claude", status: "idle", ...times, ...about };
}

/** As a page does: a computer that is busy says after a while what it has so far, and up to where. */
async function find(chats: Session[], text: string): Promise<FoundChat[]> {
  const all: FoundChat[] = [];
  let after: SearchedUpTo | undefined;
  do {
    const { found, next } = await searchChats(chats, { text, after, logOf });
    all.push(...found);
    after = next;
  } while (after);
  return all;
}

test("finds what was said, however it came and was written, and nothing else", async () => {
  const chats = [
    chat("a", [asked("Où est le CAFÉ ?"), said("It is "), said("in the lo"), said("gin page"), did("login output")]),
    chat("b", [asked("修复登录页面"), did("cafe"), said("a login of a subagent", undefined, "t"), said("好的")]),
  ];
  expect(await find(chats, "cafe")).toEqual([{ sessionId: "a", seq: 1, at: 1000, text: "Où est le CAFÉ ?" }]);
  expect(await find(chats, "LOGIN")).toEqual([{ sessionId: "a", seq: 2, at: 1001, text: "It is in the login page" }]);
  expect((await find(chats, "登录")).map(({ sessionId }) => sessionId)).toEqual(["b"]);
  for (const nothing of ["agent_message_chunk", "output", "subagent"]) expect(await find(chats, nothing)).toEqual([]);
});

test("each word is in one message, or in what the chat is called", async () => {
  const entries = [asked("the header is wrong"), said("the button too", "m1"), said("header and button, fixed", "m2")];
  const chats = [chat("a", entries), chat("b", [asked("only the header")], { title: "Button" })];
  expect((await find(chats, "button header")).map(({ sessionId, seq }) => [sessionId, seq])).toEqual([
    ["b", 1],
    ["a", 3],
  ]);
  expect(await find(chats, "button missing")).toEqual([]);
  const namesOf = () => ["Claude Code", "Mini"];
  const { found } = await searchChats(chats, { text: "claude code mini only", namesOf, logOf });
  expect(found.map(({ sessionId }) => sessionId)).toEqual(["b"]);
});

test("a long message is cut to where the first word is", async () => {
  const [one] = await find([chat("a", [said(`${"x ".repeat(500)}**here** it is ${"y ".repeat(500)}`)])], "is here");
  expect(one?.text).toStartWith("…x x x x x x x x here it is y");
  expect(one?.text.length).toBeLessThan(170);
});

test("an answer has so many, and the next goes on after them", async () => {
  const chats = Array.from({ length: 50 }, (_, i) => ({ ...chat(`c${i}`, [asked("same")]), updatedAt: i % 7 }));
  const ids: string[] = [];
  let after: { at: number; id: string } | undefined;
  do {
    const { found, next } = await searchChats(chats, { text: "same", after, logOf });
    ids.push(...found.map(({ sessionId }) => sessionId));
    after = next;
  } while (after);
  expect(ids.toSorted()).toEqual(chats.map(({ id }) => id).toSorted());
});

test("what was put into a prompt is not what the person typed", () => {
  const text = (words: string) => typedIn([{ type: "text", text: words }]);
  expect(text("<system-reminder>\nkey\n</system-reminder>\nFix <b>this</b>")).toBe("Fix <b>this</b>");
  expect(text("<bash-input>ls</bash-input>\n<bash-stdout>secret</bash-stdout>")).toBe("ls");
  expect(text('<file-selection path="a.ts">\ncode\n</file-selection>\nWhat is it?')).toBe("What is it?");
});
