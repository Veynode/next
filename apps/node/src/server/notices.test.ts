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
let marks: number;
let notices: Notices;
const become = (change: Partial<Session>) => {
  session = { ...idle, ...change };
  notices.hear(session);
};
const isUnseen = () => session.unseen === true;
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
  marks = 0;
  notices = new Notices({
    pages: () => pages,
    find: (id) => (id === session.id ? session : undefined),
    isNothing: () => stopped,
    tell: ({ sessionId, body, take }, isDone) =>
      told.push(`${sessionId} ${isDone ? "done" : "asks"}: ${body}${take === undefined ? "" : ` at ${take}`}`),
    mark: (_id, unseen) => {
      marks++;
      session = { ...session, unseen: unseen || undefined };
      notices.hear(session);
    },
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
  const page: Attending = { open: new Map([["s", Date.now()]]) };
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
  const page: Attending = { open: new Map([["s", Date.now()]]) };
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

test("a chat that was done while the person looked at another is unseen until they have opened it on any device", () => {
  const [desk, phone]: Attending[] = [{ open: new Map([["other", 0]]) }, { open: new Map() }];
  pages = [desk!, phone!];
  attend(desk!);
  become({ status: "running" });
  become({ status: "idle" });
  expect(isUnseen()).toBe(true);
  // Open on a page that nobody is at.
  phone!.open = new Map([["s", Date.now()]]);
  notices.look();
  jest.advanceTimersByTime(5000);
  expect(isUnseen()).toBe(true);
  // Under a finger that scrolls the list.
  phone!.open = new Map();
  attend(phone!);
  phone!.open = new Map([["s", Date.now()]]);
  notices.look();
  jest.advanceTimersByTime(300);
  phone!.open = new Map();
  notices.look();
  jest.advanceTimersByTime(5000);
  expect(isUnseen()).toBe(true);
  phone!.open = new Map([["s", Date.now()]]);
  notices.look();
  jest.advanceTimersByTime(1000);
  expect(isUnseen()).toBe(false);
  expect(marks).toBe(2);
});

test("whoever has the chat before them when it is done has seen it, unless they had walked away", () => {
  const page: Attending = { open: new Map([["s", Date.now()]]) };
  pages = [page];
  const run = () => {
    jest.advanceTimersByTime(5000);
    become({ status: "running" });
    become({ status: "idle" });
  };
  attend(page);
  run();
  notices.leave(page, "s");
  page.open = new Map();
  notices.look();
  expect(isUnseen()).toBe(false);
  page.open = new Map([["s", Date.now()]]);
  attend(page);
  run();
  expect(isUnseen()).toBe(false);
  jest.advanceTimersByTime(60_000);
  expect(isUnseen()).toBe(true);
  attend(page);
  expect(isUnseen()).toBe(false);
});

test("a glance at a chat that was left open elsewhere does not count, and an archived one stays without a mark", () => {
  const [desk, phone]: Attending[] = [{ open: new Map([["s", Date.now()]]) }, { open: new Map() }];
  pages = [desk!, phone!];
  const finishAtDesk = () => {
    jest.advanceTimersByTime(5000);
    attend(desk!);
    become({ status: "running" });
    jest.advanceTimersByTime(5000);
    become({ status: "idle" });
  };
  finishAtDesk();
  jest.advanceTimersByTime(5000);
  attend(phone!);
  phone!.open = new Map([["s", Date.now()]]);
  notices.look();
  jest.advanceTimersByTime(150);
  notices.leave(phone!, "s");
  phone!.open = new Map();
  notices.look();
  jest.advanceTimersByTime(60_000);
  expect(isUnseen()).toBe(true);
  finishAtDesk();
  become({ archivedAt: Date.now() });
  jest.advanceTimersByTime(120_000);
  expect(isUnseen()).toBe(false);
});

test("what the person stopped, a side chat and a run are never unseen", () => {
  for (const change of [{ parentSessionId: "p" }, { run: { task: "t" } }, {}]) {
    stopped = Object.keys(change).length === 0;
    become({ ...change, status: "running" });
    become({ ...change, status: "idle" });
    jest.advanceTimersByTime(3000);
  }
  expect(marks).toBe(0);
});
