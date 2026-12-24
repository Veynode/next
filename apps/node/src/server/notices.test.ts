import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { Session } from "@veynode/protocol";

import { type Attending, Notices } from "./notices";

const idle: Session = {
  id: "s",
  agent: "claude",
  cwd: "/",
  title: "Fix it",
  status: "idle",
  createdAt: 0,
  updatedAt: 0,
};
const asking = { requestId: "q", at: 0, text: "rm -r dist" };

let session: Session;
let pages: Attending[];
let stopped: boolean;
let told: string[];
let notices: Notices;
const become = (change: Partial<Session>) => {
  session = { ...idle, ...change };
  notices.hear(session);
};
const attend = (page: Attending) => {
  page.attendedAt = Date.now();
  notices.look();
};

beforeEach(() => {
  jest.useFakeTimers();
  session = idle;
  pages = [];
  stopped = false;
  told = [];
  notices = new Notices({
    pages: () => pages,
    find: () => session,
    wasStopped: () => stopped,
    tell: ({ sessionId, body, take }, isDone) =>
      told.push(`${sessionId} ${isDone ? "done" : "asks"}: ${body}${take === undefined ? "" : ` at ${take}`}`),
  });
});
afterEach(() => {
  notices.stop();
  jest.useRealTimers();
});

test("a question and the end of a turn are told once, when nobody is there", () => {
  become({ status: "running" });
  become({ status: "waiting", asking });
  become({ status: "waiting", asking, title: "Another title" });
  jest.advanceTimersByTime(3000);
  expect(told).toEqual(["s asks: Waits for you: rm -r dist"]);
  become({ status: "running" });
  become({ status: "idle", said: "All is fixed" });
  jest.advanceTimersByTime(3000);
  expect(told.slice(1)).toEqual(["s done: All is fixed"]);
});

test("what is over at once, and what the person stopped, is not told", () => {
  become({ status: "waiting", asking });
  become({ status: "running" });
  become({ status: "idle" });
  become({ status: "running" });
  stopped = true;
  become({ status: "idle" });
  jest.advanceTimersByTime(120_000);
  expect(told).toEqual([]);
});

test("while the person is at a page it waits, and comes a minute after they walked away", () => {
  const page: Attending = { open: new Set(["s"]) };
  pages = [page];
  attend(page);
  become({ status: "running" });
  jest.advanceTimersByTime(20_000);
  become({ status: "idle", said: "Done with it" });
  jest.advanceTimersByTime(39_000);
  expect(told).toEqual([]);
  jest.advanceTimersByTime(2000);
  expect(told).toEqual(["s done: Done with it"]);
});

test("what they have seen in the chat is not told, but a question they left open is", () => {
  const page: Attending = { open: new Set(["s"]) };
  pages = [page];
  attend(page);
  become({ status: "running" });
  become({ status: "idle" });
  jest.advanceTimersByTime(1000);
  attend(page);
  jest.advanceTimersByTime(120_000);
  expect(told).toEqual([]);
  attend(page);
  become({ status: "waiting", asking });
  jest.advanceTimersByTime(1000);
  attend(page);
  page.attendedAt = undefined;
  notices.look();
  jest.advanceTimersByTime(2000);
  expect(told).toHaveLength(1);
});

test("a side chat asks in the name of its chat, and does not say that it is done", () => {
  become({ parentSessionId: "p", status: "waiting", asking });
  jest.advanceTimersByTime(3000);
  become({ parentSessionId: "p", status: "idle" });
  jest.advanceTimersByTime(3000);
  expect(told).toEqual(["p asks: Waits for you: rm -r dist"]);
});

test("only what is to be done by hand says where that is, and not while another question comes first", () => {
  const takeover = { requestId: "t", task: "Sign in", reason: "", until: "" };
  become({ takeover, asking: { requestId: "t", at: 0, text: "Sign in" } });
  jest.advanceTimersByTime(3000);
  become({ status: "waiting", takeover, asking });
  jest.advanceTimersByTime(3000);
  expect(told).toEqual(["s asks: Waits for you: Sign in at t", "s asks: Waits for you: rm -r dist"]);
});
