import { RequestError } from "@agentclientprotocol/sdk";
import type { SessionEntry, SessionUpdate } from "@veynode/protocol";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { failureIn, failureOf, isUnanswered, NotStarted, onceMore, retryIn, wantsSignIn } from "./failures";
import { Log } from "./log";

const meta = (category: string, actions: string[] = [], severity = "error") => ({
  jetbrains: { air: { sessionFailure: { category, actions, severity, title: "Said" } } },
});

test("what the adapters sort only by what helps is told apart, also in an error, and one that is tried again is none", () => {
  const kind = (category: string, ...actions: string[]) => failureIn(meta(category, actions), "A")?.kind;
  expect([kind("limit"), kind("limit", "retry"), kind("limit", "new_session")]).toEqual(["limit", "busy", "full"]);
  expect([kind("service", "retry"), kind("access", "login"), kind("later")]).toEqual(["service", "sign_in", "other"]);
  expect(failureIn({}, "A")).toBeUndefined();
  expect(failureIn(meta("service"), "A", "connection")?.kind).toBe("connection");
  expect(failureIn(meta("limit"), "A", "connection")?.kind).toBe("limit");

  const resetsAt = "2026-12-24T10:00:00Z";
  const usedUp = { kind: "limit", resetsAt: Date.parse(resetsAt) };
  expect(failureOf(new RequestError(-32003, "Used up", { resetsAt }), "A")).toMatchObject({
    ...usedUp,
    words: "Used up",
  });
  const both = new RequestError(-32003, "Used up", { resetsAt, _meta: meta("limit") });
  expect(failureOf(both, "A")).toMatchObject({ ...usedUp, words: "Said" });
  expect(failureOf(new Error("Not installed"), "A")).toBeUndefined();
  const words = "A did not start: 67 | code\nError: it broke";
  expect(failureOf(new NotStarted(words), "A")).toEqual({ kind: "other", agent: "A", words });

  const warning = (category: string): SessionUpdate => ({
    sessionUpdate: "session_info_update",
    _meta: meta(category, [], "warning"),
  });
  expect(failureIn(warning("connection")._meta, "A")).toBeUndefined();
  expect(["connection", "limit", "unknown"].map((category) => retryIn(warning(category)))).toEqual([
    "connection",
    "service",
    undefined,
  ]);
});

test("a model that needs an account is told apart from other errors by what the agent says", () => {
  const said = (words: string) => failureOf(RequestError.internalError(undefined, words), "A")!;
  const needed = said("You need to sign in to use this model.");
  expect(needed).toMatchObject({ kind: "other", words: "You need to sign in to use this model." });
  expect(wantsSignIn(needed)).toBe(true);
  expect(wantsSignIn(said("401 token expired or incorrect"))).toBe(true);
  expect(wantsSignIn(said("Invalid design input"))).toBe(false);
});

test("the same is asked once more, all of it, until something was done of it", () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-failures-"));
  try {
    const log = new Log(join(home, "events.jsonl"));
    const say = (...entries: SessionEntry[]) => {
      for (const entry of entries) log.add({ seq: log.length + 1, at: 0, ...entry });
      log.write();
      return onceMore(log)?.map((block) => block.type === "text" && block.text);
    };
    const prompt = (text: string): SessionEntry => ({ type: "prompt", content: [{ type: "text", text }] });
    const again: SessionEntry = { type: "prompt", content: [], again: true };
    const failed: SessionEntry = { type: "error", message: "" };
    const update = (update: SessionUpdate): SessionEntry => ({ type: "update", update });
    expect(say(prompt("before"), { type: "turn_end", stopReason: "end_turn" })).toBeUndefined();
    const notice = update({ sessionUpdate: "notice", severity: "warning", title: "" } as SessionUpdate);
    expect(say(prompt("one"), prompt("two"), notice, failed)).toEqual(["one", "two"]);
    expect(say(again, failed)).toEqual(["one", "two"]);
    const call = update({ sessionUpdate: "tool_call", toolCallId: "t", title: "" });
    expect(say(again, call, failed)).toEqual(["Continue"]);
    expect(say(again, failed)).toEqual(["Continue"]);
    expect(say(prompt("three"), failed)).toEqual(["three"]);
    // What the person takes back meanwhile is no answer.
    const asked = log.length;
    say(prompt("four"), { type: "disallow", id: "a" });
    expect(isUnanswered(log, asked + 1)).toBe(true);
    say(call);
    expect(isUnanswered(log, asked + 1)).toBe(false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
