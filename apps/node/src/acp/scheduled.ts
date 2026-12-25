import { type Allowance, repeatText, type ScheduledConfig, type ScheduledTask } from "@veynode/protocol";
import { beginning } from "@veynode/protocol/printed";

import type { KeptRun, KeptTask, ScheduledStore } from "../store/scheduled-store";
import { cut } from "./asking";
import { plain } from "./last-words";
import { nextRun } from "./next-run";

/** A timer stands still while the computer sleeps, so none is as long as the whole wait. */
const LOOK_MS = 60_000;
/** More than this after its time it is worth a word. */
const LATE_MS = 5 * 60_000;
const MOST_TASKS = 50;
/** The chats of older ones are deleted. */
const MOST_RUNS = 15;
/** So many in a row, and it rests until the person looks at it. */
const MOST_FAILURES = 3;
/** Of what came of the last run, for the next one. */
const LONGEST_BEFORE = 2000;

/** How the work of a chat came out, once all of it is done. */
export type Outcome = { how: "done" | "failed" | "stopped"; text: string | undefined };

type Needs = {
  store: Pick<ScheduledStore, "all" | "set">;
  /** Starts a chat for a run and gives its id. Throws when that cannot be. */
  begin: (task: KeptTask) => string;
  /** Undefined while there is still something to do. Null: there is no such chat. */
  outcomeOf: (sessionId: string) => Outcome | undefined | null;
  /** Whether it is at work, also when it is only about to go on after a restart. */
  isAtWork: (sessionId: string) => boolean;
  /** A run is not kept any more. The person may have gone on with its chat, which stays then. */
  drop: (sessionId: string) => void;
  /** Its times go by without it. `why`: in words for the person. */
  onFailed: (task: KeptTask, why: string) => void;
  onChange: () => void;
};

/** What an agent answers when there is nothing to tell. */
const NOTHING_NEW = "Nothing new";
export const isNothing = (said: string | undefined): boolean =>
  said !== undefined && /^\W*nothing new\W*$/i.test(said.trim());

/**
 * What agents do at set times. Each run is a chat of its own. A time that was missed, as the computer slept or was off,
 * comes once when it is back, and one that comes while the last run is not over is left out.
 */
export class Scheduled {
  readonly #needs: Needs;
  #timer: Timer | undefined;
  #isOn = false;

  constructor(needs: Needs) {
    this.#needs = needs;
  }

  /** Once there are chats. What ran when the node stopped is over, but for what goes on by itself. */
  start(): void {
    this.#isOn = true;
    for (const task of this.all())
      for (const run of task.runs)
        if (run.state === "running" && !(run.sessionId !== undefined && this.#needs.isAtWork(run.sessionId)))
          this.#end(task.id, run, true);
    this.#wind();
  }

  close(): void {
    this.#isOn = false;
    clearTimeout(this.#timer);
  }

  all(): KeptTask[] {
    return this.#needs.store.all();
  }

  /** As pages get them. */
  told(): ScheduledTask[] {
    return this.all().map((task) => ({ ...task, runs: task.runs.map(({ text: _text, ...run }) => run) }));
  }

  /** All that was said last in a run. */
  resultOf(id: string, runId: string): string | null {
    const run = this.get(id).runs.find((one) => one.id === runId);
    return run?.text ?? run?.said ?? null;
  }

  find(id: string): KeptTask | undefined {
    return this.all().find((one) => one.id === id);
  }

  get(id: string): KeptTask {
    const task = this.find(id);
    if (!task) throw new Error("This task does not exist any more");
    return task;
  }

  /** Whether one begins within so many ms. */
  isDueWithin(ms: number): boolean {
    return this.all().some(({ next }) => next !== undefined && next - Date.now() <= ms);
  }

  set(config: ScheduledConfig, id?: string): string {
    const before = id === undefined ? undefined : this.get(id);
    const next = nextRun(config.when, config.zone, Date.now());
    const isSameTime =
      before && JSON.stringify([before.when, before.zone]) === JSON.stringify([config.when, config.zone]);
    if (next === undefined && !isSameTime) throw new Error("That time is over");
    if (!before && this.all().length >= MOST_TASKS)
      throw new Error(`There are ${MOST_TASKS} tasks already. Delete one first`);
    const task: KeptTask = {
      ...config,
      id: before?.id ?? crypto.randomUUID(),
      createdAt: before?.createdAt ?? Date.now(),
      next: before?.paused ? undefined : next,
      paused: before?.paused,
      // What was allowed there is about other files elsewhere, and to another agent.
      allowed: before && before.cwd === config.cwd && before.agent === config.agent ? before.allowed : [],
      runs: before?.runs ?? [],
    };
    this.#keep(before ? this.all().map((one) => (one === before ? task : one)) : [...this.all(), task]);
    return task.id;
  }

  remove(id: string): void {
    const task = this.get(id);
    this.#keep(this.all().filter((one) => one !== task));
    this.#drop(task.runs);
  }

  pause(id: string, paused: boolean): void {
    const task = this.get(id);
    if ((task.paused !== undefined) === paused) return;
    const next = paused ? undefined : nextRun(task.when, task.zone, Date.now());
    if (!paused && next === undefined) throw new Error("That time is over. Give it another one");
    this.#change(id, { paused: paused ? "person" : undefined, next });
  }

  /** Now, for the person. */
  run(id: string): void {
    const task = this.get(id);
    if (isRunning(task)) throw new Error("It is running already");
    this.#begin(task, undefined);
  }

  see(id: string): void {
    const task = this.get(id);
    if (task.runs.every(({ seen, state }) => seen || state === "running")) return;
    this.#change(id, {
      runs: task.runs.map((run) => (run.state === "running" ? run : { ...run, seen: true as const })),
    });
  }

  allow(id: string, allowance: Allowance): void {
    const task = this.find(id);
    if (task && !task.allowed.some((one) => one.id === allowance.id))
      this.#change(id, { allowed: [...task.allowed, allowance] });
  }

  forbid(id: string, allowance: string): void {
    this.#change(id, { allowed: this.get(id).allowed.filter((one) => one.id !== allowance) });
  }

  /** Whether this chat is a run that is not over yet. */
  waitsFor(sessionId: string): boolean {
    return this.#runIn(sessionId) !== undefined;
  }

  /** A chat has nothing to do any more. It may be a run, and this may be said again and again. */
  rests(sessionId: string): void {
    const { id, run } = this.#runIn(sessionId) ?? {};
    if (this.#isOn && run) this.#end(id!, run);
  }

  #runIn(sessionId: string): { id: string; run: KeptRun } | undefined {
    for (const { id, runs } of this.all()) {
      const run = runs.find((one) => one.sessionId === sessionId && one.state === "running");
      if (run) return { id, run };
    }
    return undefined;
  }

  /** For the agent, behind the words of the task: how it works here, and what came of it last time. */
  noteFor(id: string): string | undefined {
    const task = this.find(id);
    if (!task) return undefined;
    // One that found nothing says nothing of what there was.
    const last = task.runs.find(({ state, quiet }) => state === "done" && !quiet);
    return `<veynode_context>
This is a scheduled task of the person's, “${task.name}” (${repeatText(task.when)}). Nobody watches while you do it: decide yourself what you can, and finish it in this turn. ${HOW[task.changes]}${task.cwd === undefined ? " It has no folder: each run gets a new, empty one, so files of an earlier run are not here." : ""}
Your last message is what the person reads, maybe on a phone: all that came of it, in the language of the task, with what matters most in a short first line. Say so when something could not be done. If there is nothing they would want to know, answer with these words alone: ${NOTHING_NEW}
${last?.text ? `What came of it last time, on ${new Date(last.at).toString()}:\n${beginning(last.text, LONGEST_BEFORE)}` : "Nothing was found before."}
</veynode_context>`;
  }

  #wind(): void {
    clearTimeout(this.#timer);
    const next = Math.min(...this.all().flatMap((one) => one.next ?? []));
    if (!this.#isOn || next === Infinity) return;
    this.#timer = setTimeout(() => this.#ring(), Math.min(Math.max(next - Date.now(), 0), LOOK_MS));
    this.#timer.unref();
  }

  #ring(): void {
    const now = Date.now();
    const due = this.all().filter(({ next }) => next !== undefined && next <= now);
    // Before anything runs: whatever happens then, it is not due again at once.
    if (due.length > 0)
      this.#keep(
        this.all().map((one) => (due.includes(one) ? { ...one, next: nextRun(one.when, one.zone, now) } : one)),
      );
    for (const { id, next } of due) {
      const task = this.find(id);
      if (!task) continue;
      if (isRunning(task)) this.#skip(task);
      else this.#begin(task, now - next! > LATE_MS ? next : undefined);
    }
    this.#wind();
  }

  /** Those that were left out in a row are one line. */
  #skip({ id, runs }: KeptTask): void {
    const [last] = runs;
    const others = last?.state === "skipped" ? runs.slice(1) : runs;
    const said = "The run before was not over yet";
    this.#add(id, others, { id: crypto.randomUUID(), at: Date.now(), state: "skipped", said, seen: true });
  }

  #begin(task: KeptTask, due: number | undefined): void {
    const run = { id: crypto.randomUUID(), at: Date.now(), ...(due !== undefined && { due }) };
    try {
      this.#add(task.id, task.runs, { ...run, sessionId: this.#needs.begin(task), state: "running" });
    } catch (error) {
      const said = (error as Error).message;
      this.#add(task.id, task.runs, { ...run, endedAt: run.at, state: "failed", said });
      this.#countFailures(task.id);
      this.#needs.onFailed(this.get(task.id), said);
    }
  }

  #add(id: string, runs: KeptRun[], run: KeptRun): void {
    const all = [run, ...runs];
    this.#change(id, { runs: all.slice(0, MOST_RUNS) });
    this.#drop(all.slice(MOST_RUNS));
  }

  #end(id: string, run: KeptRun, isLost = false): void {
    const outcome = run.sessionId === undefined ? null : this.#needs.outcomeOf(run.sessionId);
    if (outcome === undefined && !isLost) return;
    const { how, text }: Outcome =
      outcome === null
        ? { how: "stopped", text: "Its chat was deleted" }
        : (outcome ?? { how: "failed", text: "Veynode was started again before it was done" });
    const ended: KeptRun = {
      ...run,
      endedAt: Date.now(),
      state: how,
      said: text && firstLine(text),
      text,
      ...(how === "done" && isNothing(text) && { quiet: true as const, seen: true as const }),
      // They know: it was they.
      ...(how === "stopped" && { seen: true as const }),
    };
    this.#change(id, { runs: this.get(id).runs.map((one) => (one.id === run.id ? ended : one)) });
    if (how === "failed") this.#countFailures(id);
  }

  #countFailures(id: string): void {
    const { runs, paused } = this.get(id);
    const last = runs.filter(({ state }) => state !== "skipped").slice(0, MOST_FAILURES);
    if (paused || last.length < MOST_FAILURES || last.some(({ state }) => state !== "failed")) return;
    this.#change(id, { paused: "failures", next: undefined });
  }

  #drop(runs: KeptRun[]): void {
    for (const { sessionId } of runs) if (sessionId !== undefined) this.#needs.drop(sessionId);
  }

  #change(id: string, change: Partial<KeptTask>): void {
    this.#keep(this.all().map((one) => (one.id === id ? { ...one, ...change } : one)));
  }

  #keep(tasks: KeptTask[]): void {
    this.#needs.store.set(tasks);
    this.#needs.onChange();
    this.#wind();
  }
}

const isRunning = ({ runs }: KeptTask): boolean => runs.some(({ state }) => state === "running");

const HOW: Record<ScheduledConfig["changes"], string> = {
  never: "You may only read: change nothing, and run nothing that changes something. What would is refused.",
  ask: "The person is asked before you change something, and may answer hours later. So do first all that needs no answer.",
  allowed: "The person allows what the task needs, and nothing beyond it.",
};

const firstLine = (text: string): string => cut(text.split("\n").map(plain).find(Boolean) ?? "");
