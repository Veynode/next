import { expect, test } from "bun:test";
import type { BackgroundTask, BenchTab, Running } from "@veynode/protocol";

import { RunningBoard } from "./running";

const session = (id: string, tasks: BackgroundTask[] = [], tabs: BenchTab[] = [], draft = false) => ({
  draft,
  session: { id },
  state: { tasks, bench: { tabs, canReopen: false } },
});
const terminal: BenchTab = { id: "t", kind: "terminal", title: "Terminal", ended: false };

function boardOf(...first: ReturnType<typeof session>[]) {
  const all = new Map(first.map((one) => [one.session.id, one]));
  const heard: Running[] = [];
  const board = new RunningBoard({ all: () => [...all.values()], find: (id) => all.get(id) }, (now) => heard.push(now));
  const quietly = (now: ReturnType<typeof session>) => void all.set(now.session.id, now);
  const becomes = (now: ReturnType<typeof session>) => {
    quietly(now);
    board.look(now.session.id);
    return heard.splice(0);
  };
  return { board, becomes, quietly };
}

test("a page hears of what runs, not of drafts or of tabs that only show something", () => {
  const { board } = boardOf(
    session("a", [], [{ id: "files", kind: "files" }, terminal]),
    session("b", [], [{ id: "details", kind: "details" }]),
    session("c", [], [terminal], true),
  );
  expect(board.all()).toEqual([{ sessionId: "a", tasks: [], tabs: [terminal] }]);
});

test("it is told when it changes, once, and that nothing runs any more", () => {
  const { board, becomes } = boardOf(session("a"));
  board.all();
  expect(becomes(session("a", [], [terminal]))).toEqual([{ sessionId: "a", tasks: [], tabs: [terminal] }]);
  expect(becomes(session("a", [], [terminal]))).toEqual([]);
  expect(becomes(session("a"))).toEqual([{ sessionId: "a", tasks: [], tabs: [] }]);
});

test("how far a workflow is and the icon of a page are no news", () => {
  const task = (tokens: number): BackgroundTask => ({
    id: "w",
    title: "Review",
    kind: "other",
    canStop: true,
    workflow: { toolCallId: "c", title: "Review", status: "running", startedAt: 1, tokens, phases: [], agents: [] },
  });
  const web: BenchTab = { id: "web-1", kind: "web", url: "https://a.example/" };
  const { becomes } = boardOf();
  expect(becomes(session("a", [task(0)], [web]))).toHaveLength(1);
  expect(becomes(session("a", [task(9)], [{ ...web, icon: { png: "data:x" } }]))).toEqual([]);
});

test("what ended and began again while no page was there is told to the next one", () => {
  const { board, becomes, quietly } = boardOf(session("a", [], [terminal]));
  board.all();
  // Nobody looks while there is no page.
  quietly(session("a"));
  expect(board.all()).toEqual([]);
  expect(becomes(session("a", [], [terminal]))).toHaveLength(1);
});
