import type { SessionEntry, SessionEvent } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { Allowances, idOfTool, isOfServer } from "./allowances";

/** A chat's log, and what the node knows of it each time it is started. */
function logOf(entries: SessionEntry[] = []) {
  const events: SessionEvent[] = [];
  const log = (entry: SessionEntry) => void events.push({ seq: events.length + 1, at: 0, ...entry });
  for (const entry of entries) log(entry);
  const kept = { events: (...types: string[]) => events.filter(({ type }) => types.includes(type)), log };
  return { events, start: () => new Allowances(() => {}, kept) };
}

const site = { id: "use shop.example", title: "Use shop.example", about: "site" as const };

test("what is allowed is still that after a restart, and what was taken back is not", () => {
  const { start } = logOf();
  start().allow(site);
  expect(start().all).toEqual([site]);
  start().takeBack(site.id);
  expect(start().all).toEqual([]);
  start().allow(site);
  expect(start().has(site.id)).toBe(true);
});

test("what an App was allowed before there was an entry for it counts, until it is taken back", () => {
  const options = [{ optionId: "always", name: "Always in this chat", kind: "allow_always" as const }];
  const asked = (requestId: string, optionId: string): SessionEntry[] => [
    {
      type: "permission",
      requestId,
      toolCall: {
        toolCallId: requestId,
        title: `Prices: ${requestId}`,
        _meta: { veynode: { app: "a", tool: requestId } },
      },
      options,
    },
    { type: "answer", requestId, answer: { kind: "option", optionId } },
  ];
  const app = { id: "a", server: "prices", tool: "preview", title: "Prices", input: {}, view: "v" };
  const { start } = logOf([{ type: "app", app }, ...asked("apply", "always"), ...asked("send", "once")]);
  const old = { name: "prices", id: undefined };
  const id = idOfTool(old, "apply");
  expect(start().all).toEqual([{ id, title: "apply", about: "app", server: "prices" }]);
  expect(isOfServer(id, old)).toBe(true);
  // Another server, which was added by that name.
  expect(isOfServer(id, { name: "prices", id: "new" })).toBe(false);
  start().takeBack(id);
  expect(start().all).toEqual([]);
});

test("what an App of another computer was allowed is not allowed for the server of that name here", () => {
  const far = { name: "prices", of: "mini", id: undefined };
  const allowed = { id: idOfTool(far, "apply"), title: "apply", about: "app" as const, server: "prices", of: "mini" };
  const app = { id: "a", server: "prices", of: "mini", tool: "preview", title: "Prices", input: {}, view: "v" };
  const toolCall = { toolCallId: "1", title: "Prices: apply", _meta: { veynode: { app: "a", tool: "apply" } } };
  const { start } = logOf([
    { type: "app", app },
    { type: "permission", requestId: "1", toolCall, options: [] },
    { type: "allow", allowed },
    { type: "answer", requestId: "1", answer: { kind: "option", optionId: "always" } },
  ]);
  expect(start().all).toEqual([allowed]);
});

test("what was taken back stays so when the end of the log is cut off, and what is allowed too", () => {
  const { start, events } = logOf([{ type: "allow", allowed: site }]);
  const other = { ...site, id: "read shop.example" };
  const now = start();
  now.takeBack(site.id);
  now.allow(other);
  now.over(() => void events.splice(1));
  expect(now.all).toEqual([other]);
  expect(start().all).toEqual([other]);
});

test("a chat begun from another one has nothing of what was allowed there", () => {
  const { start, events } = logOf([
    { type: "allow", allowed: site },
    { type: "branch", sessionId: "other", title: "Other" },
  ]);
  const now = start();
  expect(now.all).toEqual([]);
  // A message of the other chat is changed here, which takes the mark away.
  now.over(() => void events.splice(1));
  expect(start().all).toEqual([]);
});
