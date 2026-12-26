import { beforeEach, expect, test } from "bun:test";
import type { SessionEntry } from "@veynode/protocol";

import { type By, Questions } from "./questions";

/** What the session hears, one after the other. */
let heard: string[];
/** How steps went on. */
let steps: object[];
let isStopped: boolean;
let questions: Questions;

const nameOf = (entry: SessionEntry) => (entry.type === "answer" ? `answer ${entry.answer.kind}` : entry.type);
const waits = () => (questions.isOpen ? `waits for ${questions.asking?.text}` : "waits for nothing");

beforeEach(() => {
  heard = [];
  steps = [];
  isStopped = false;
  questions = new Questions({
    events: () => ({ about: () => [], open: [] }),
    log: (entry) => {
      heard.push(nameOf(entry));
      if (entry.type === "update") steps.push(entry.update);
    },
    clean: (said) => said,
    isStopped: () => isStopped,
    onChange: () => heard.push(waits()),
    onRuns: () => heard.push(questions.takeover?.runs ? "runs" : "runs no more"),
  });
});

const options = [{ optionId: "yes", name: "Yes", kind: "allow_once" as const }];
const ask = (title: string, by?: By, signal?: AbortSignal) => {
  const toolCall = { toolCallId: title, title };
  return questions.ask((requestId) => ({ type: "permission", requestId, toolCall, options }), by, signal);
};
const offerCommand = () => {
  const terminal = { tabId: "t", title: "Terminal", command: "bun run dev" };
  const takeover = { task: "Start it", reason: "", until: "", terminal };
  return questions.ask((requestId) => ({ type: "takeover", requestId, takeover }), "takeover");
};

test("the oldest question is the one shown, and each change comes after its line in the log and before the asker", async () => {
  const first = ask("first").then(({ kind }) => heard.push(`first got ${kind}`));
  const { requestId } = questions.asking!;
  void ask("second");
  expect(heard).toEqual(["permission", "waits for first", "permission", "waits for first"]);
  heard = [];
  questions.answer(requestId, { kind: "option", optionId: "yes" });
  await first;
  expect(heard).toEqual(["answer option", "waits for second", "first got option"]);
  expect(() => questions.answer(requestId, { kind: "decline" })).toThrow("This question is no longer open");
});

test("what the agent waits for goes with its turn, and nothing else", () => {
  for (const by of ["agent", "app", "server", "agent"] as const) void ask(by, by);
  void offerCommand();
  heard = [];
  questions.drop("agent");
  expect(heard).toEqual(["answer cancelled", "waits for app", "answer cancelled", "waits for app"]);
  expect([questions.holdsAgent, questions.wantAnswer]).toEqual([false, true]);
  questions.drop("server", "takeover");
  expect([questions.isOpen, questions.wantAnswer]).toEqual([true, false]);
});

test("one that is taken back after it was answered stays as it was answered", async () => {
  const taken = new AbortController();
  const asked = ask("first", "server", taken.signal);
  questions.answer(questions.asking!.requestId, { kind: "option", optionId: "yes" });
  heard = [];
  taken.abort();
  expect(await asked).toEqual({ kind: "option", optionId: "yes" });
  expect(heard).toEqual([]);
});

test("only an App still asks while the turn is stopped", async () => {
  isStopped = true;
  expect(await ask("first")).toEqual({ kind: "cancelled" });
  expect(heard).toEqual([]);
  void ask("second", "app");
  expect(heard).toEqual(["permission", "waits for second"]);
});

test("a command that runs is no change of what waits, before it is over", async () => {
  const over = Promise.withResolvers<boolean>();
  const started: string[] = [];
  const terminals = { run: (tabId: string) => void started.push(tabId), isOver: () => over.promise };
  const asked = offerCommand();
  const { requestId } = questions.takeover!;
  heard = [];
  questions.runCommand(requestId, terminals);
  // On two devices.
  questions.runCommand(requestId, terminals);
  expect([started, heard]).toEqual([["t"], ["runs"]]);
  over.resolve(true);
  expect(await asked).toEqual({ kind: "handed_back", done: true, ended: true });
  expect(heard).toEqual(["runs", "answer handed_back", "waits for nothing"]);
});

test("the person can still say how a command went of which nobody knows when it ends", async () => {
  void offerCommand();
  heard = [];
  const isOver = Promise.reject(new Error("Its tab was closed"));
  questions.runCommand(questions.takeover!.requestId, { run: () => {}, isOver: () => isOver });
  await new Promise(setImmediate);
  expect(heard).toEqual(["runs", "runs no more"]);
  expect(questions.takeover).toMatchObject({ task: "Start it", runs: undefined });
});

test("a step whose yes could not be done has failed, and whoever asked hears why", async () => {
  const asked = questions.askInStep({ title: "Open it" }, "", options, undefined, undefined, async () => {
    throw new Error("Mini is not connected now");
  });
  questions.answer(questions.asking!.requestId, { kind: "option", optionId: "yes" });
  await expect(asked).rejects.toThrow("Mini is not connected now");
  expect(steps).toMatchObject([
    { status: "failed", content: [{ content: { text: "This did not work: Mini is not connected now" } }] },
  ]);
});
