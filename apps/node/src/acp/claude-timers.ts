import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { Wake } from "@veynode/protocol";

import type { Planned } from "../store/session-store";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Claude Code lets go of a task that repeats after this long. */
const LONGEST = 30 * DAY;
/** It fires a little later than it says, so as not to do so with everybody else's. */
const LATE = 5 * MINUTE;

/** When each is over for sure, by its id. */
type CronTasks = Record<string, number>;
type Plans = Record<string, Planned>;
type Call = {
  tool: unknown;
  input: Partial<Record<"id" | "cron" | "recurring" | "delaySeconds", unknown> & Record<"reason" | "prompt", string>>;
};
/** A timer of JavaScript cannot wait longer. */
const LONGEST_WAIT = 2 ** 31 - 1;
/** A page shows a line or two of it. */
const MOST_WORDS = 300;

/**
 * What Claude Code is to do at a time, as with `/loop`: that is in its process, and ends with it. It tells of it only by
 * the calls of its tools. A task (`CronCreate`) is there again when the session is opened in a new process, a wakeup
 * (`ScheduleWakeup`) is not.
 */
export class ClaudeTimers {
  #tasks: CronTasks;
  #plans: Plans;
  #wakeup = 0;
  /** What it said of that, and when it is without `LATE`. */
  #next: Wake | undefined;
  #telling: Timer | undefined;
  /** Those that run. The first update has the name, the next what it is asked, and the last what became of it. */
  readonly #calls = new Map<string, Call>();

  /** `onWakes`: `wakes` is not what it was. */
  constructor(
    tasks: CronTasks,
    private readonly onTasks: (tasks: CronTasks, plans: Plans) => void,
    plans: Plans = {},
    private readonly onWakes: () => void = () => {},
  ) {
    this.#tasks = tasks;
    this.#plans = plans;
    this.#wait();
  }

  /** When it goes on by itself, the next first. */
  get wakes(): Wake[] {
    const planned = this.#open.flatMap(([id, until]): Wake[] => {
      const plan = this.#plans[id];
      const at = plan && (plan.once ? until - LATE : nextOf(plan.cron));
      return at === undefined ? [] : [{ at, what: plan!.what, ...(!plan!.once && { repeats: true as const }) }];
    });
    return [...planned, ...(this.#next ? [this.#next] : [])]
      .filter(({ at }) => at > Date.now())
      .toSorted((a, b) => a.at - b.at);
  }

  /** How long the last of them may still take. */
  get left(): number {
    return Math.max(0, this.#wakeup - Date.now(), ...this.#open.map(([, until]) => until - Date.now()));
  }

  get hasTasks(): boolean {
    return this.#open.length > 0;
  }

  get hasWakeup(): boolean {
    return this.#wakeup > Date.now();
  }

  /** When it wakes up, for the next node. */
  get wakeup(): number {
    return this.#wakeup;
  }
  set wakeup(at: number) {
    this.#wakeup = at;
  }

  /** What `wakes` says of the wakeup, for the next node too. */
  get next(): Wake | undefined {
    return this.#next;
  }
  set next(wake: Wake | undefined) {
    this.#next = wake;
    this.#tell();
  }

  /** The process is gone. */
  ended(): void {
    this.#wakeup = 0;
    this.#calls.clear();
    if (this.#next) this.next = undefined;
  }

  hear(update: SessionUpdate): void {
    if (update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update") return;
    const { toolCallId, status, rawInput, content } = update;
    const { toolName } = (update._meta?.claudeCode ?? {}) as { toolName?: unknown };
    const known = this.#calls.get(toolCallId);
    if (!known && !["CronCreate", "CronDelete", "ScheduleWakeup"].includes(String(toolName))) return;
    const call: Call = { tool: known?.tool ?? toolName, input: { ...known?.input, ...(rawInput as Call["input"]) } };
    if (status !== "completed" && status !== "failed") return void this.#calls.set(toolCallId, call);
    this.#calls.delete(toolCallId);
    if (status === "failed") return;
    const { tool, input } = call;
    const words = content?.map((part) => (part.type === "content" && "text" in part.content ? part.content.text : ""));
    const said = words?.join("") ?? "";
    const what = String(input.reason ?? input.prompt ?? "")
      .trim()
      .slice(0, MOST_WORDS);
    if (tool === "ScheduleWakeup") {
      const seconds = Number(input.delaySeconds);
      // Without one it takes back the one there is.
      this.#wakeup = seconds > 0 ? Math.max(this.#wakeup, Date.now() + seconds * 1000 + LATE) : 0;
      // It moves the time a little, and says to when.
      const left = Number(/\bin (\d+)s\b/.exec(said)?.[1] ?? seconds);
      this.next = seconds > 0 ? { at: Date.now() + left * 1000, what } : undefined;
    } else if (tool === "CronDelete") {
      this.#keep(this.#open.filter(([id]) => id !== input.id));
    } else {
      const id = /\b(?:job|task) (\w+)/.exec(said)?.[1] ?? toolCallId;
      const cron = String(input.cron);
      const once = input.recurring === false ? nextOf(cron) : undefined;
      this.#plans = { ...this.#plans, [id]: { cron, what, ...(once !== undefined && { once: true }) } };
      this.#keep([...this.#open, [id, once === undefined ? Date.now() + LONGEST : once + LATE]]);
    }
  }

  get #open() {
    return Object.entries(this.#tasks).filter(([, until]) => until > Date.now());
  }

  #keep(tasks: [id: string, until: number][]): void {
    this.#tasks = Object.fromEntries(tasks);
    this.#plans = Object.fromEntries(Object.entries(this.#plans).filter(([id]) => id in this.#tasks));
    this.onTasks(this.#tasks, this.#plans);
    this.#tell();
  }

  #tell(): void {
    this.#wait();
    this.onWakes();
  }

  /** Until the next one is due: then another one is the next. */
  #wait(): void {
    clearTimeout(this.#telling);
    const [first] = this.wakes;
    if (first) this.#telling = setTimeout(() => this.#tell(), Math.min(first.at - Date.now(), LONGEST_WAIT)).unref();
  }
}

const FIELDS = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
] as const;

/** When a line of cron is next, in the time of this computer. Undefined for one that is not understood, or never is. */
export function nextOf(cron: string): number | undefined {
  const parts = cron.trim().split(/\s+/);
  const [minutes, hours, days, months, weekdays] = FIELDS.map(([least, most], i) => valuesOf(parts[i], least, most));
  if (parts.length !== 5 || !minutes || !hours || !days || !months || !weekdays) return undefined;
  if (weekdays.has(7)) weekdays.add(0);
  // Where both say something, one of them is enough.
  const either = !parts[2]!.startsWith("*") && !parts[4]!.startsWith("*");
  const now = Date.now();
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  for (let i = 0; i <= 366; i++, day.setDate(day.getDate() + 1)) {
    if (!months.has(day.getMonth() + 1)) continue;
    const [fits, alsoFits] = [days.has(day.getDate()), weekdays.has(day.getDay())];
    if (either ? !fits && !alsoFits : !fits || !alsoFits) continue;
    for (const hour of hours)
      for (const minute of minutes) {
        const at = new Date(day).setHours(hour, minute);
        if (at > now) return at;
      }
  }
  return undefined;
}

/** What one field stands for, the least first: `*`, `5`, `1-5`, `*\/10` and lists of these. */
function valuesOf(field: string | undefined, least: number, most: number): Set<number> | undefined {
  const values = new Set<number>();
  for (const part of field?.split(",") ?? []) {
    const [, from, to, step] = /^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part) ?? [];
    if (from === undefined && !part.startsWith("*")) return undefined;
    const first = Number(from ?? least);
    const last = Number(to ?? (from === undefined || step !== undefined ? most : from));
    if (first < least || last > most || step === "0") return undefined;
    for (let value = first; value <= last; value += Number(step ?? 1)) values.add(value);
  }
  return new Set([...values].toSorted((a, b) => a - b));
}
