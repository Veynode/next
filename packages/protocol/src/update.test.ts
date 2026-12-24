import { expect, test } from "bun:test";

import type { NodeMessage, Results } from "./messages";
import { parseRequest } from "./requests";
import type { Update } from "./update";

type Hello = Extract<NodeMessage, { event: "hello" }>;

/*
 * Never change what is here to make it pass. Computers with 0.2.0-beta.12 say and hear exactly this, and with it the
 * page of any later version brings them to the newest one (index.ts).
 */
test("a computer of any version can be told to update, in the words of 0.2.0-beta.12", () => {
  const asked = [
    { id: 1, method: "update/check", params: {} },
    { id: 2, method: "update/now", params: { anyway: false } },
    { id: 3, method: "update/now", params: { anyway: true } },
  ];
  for (const request of asked) expect(parseRequest(JSON.stringify(request)) as unknown).toEqual(request);

  // What it says has no schema: that a page still understands it, the types tell.
  const update = { version: "0.2.0-beta.12", stage: "found" } satisfies Update;
  const next = "0.2.0-beta.13";
  const said = [
    { event: "update", update: { ...update, next, stage: "coming", share: 0.5 } },
    { event: "update", update: { ...update, next, stage: "ready", failed: { why: "It ended", isBack: true } } },
    { event: "update", update: { ...update, next, stage: "starting" } },
    { event: "update", update: { ...update, next, byHand: { why: "permission", command: "npm" } } },
    { event: "update", update: { ...update, next, byHand: { why: "terminal", command: "npm" } } },
    { event: "update", update: { ...update, next, byHand: { why: "unknown", command: "npm" } } },
  ] satisfies NodeMessage[];
  const hello = { protocol: 49, oldest: 24, name: "Mini", update } satisfies Partial<Hello>;
  const checked = null satisfies Results["update/check"];
  const interrupted = [{ sessionId: "s", title: "Fix it" }] satisfies Results["update/now"];
  expect([hello, said, checked, interrupted]).toBeDefined();
});
