import type { SessionUpdate } from "@agentclientprotocol/sdk";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Claude Code lets go of a task that repeats after this long. */
const LONGEST = 30 * DAY;
/** It fires a little later than it says, so as not to do so with everybody else's. */
const LATE = 5 * MINUTE;

/** When each is over for sure, by its id. */
type CronTasks = Record<string, number>;
type Call = { tool: unknown; input: { id?: unknown; cron?: unknown; recurring?: unknown; delaySeconds?: unknown } };

/**
 * What Claude Code is to do at a time, as with `/loop`: that is in its process, and ends with it. It tells of it only by
 * the calls of its tools. A task (`CronCreate`) is there again when the session is opened in a new process, a wakeup
 * (`ScheduleWakeup`) is not.
 */
export class ClaudeTimers {
  #tasks: CronTasks;
  #wakeup = 0;
  /** Those that run. The first update has the name, the next what it is asked, and the last what became of it. */
  readonly #calls = new Map<string, Call>();
  readonly #onTasks: (tasks: CronTasks) => void;

  constructor(tasks: CronTasks, onTasks: (tasks: CronTasks) => void) {
    this.#tasks = tasks;
    this.#onTasks = onTasks;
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

  /** The process is gone. */
  ended(): void {
    this.#wakeup = 0;
    this.#calls.clear();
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
    if (tool === "ScheduleWakeup") {
      const seconds = Number(input.delaySeconds);
      // Without one it takes back the one there is.
      this.#wakeup = seconds > 0 ? Math.max(this.#wakeup, Date.now() + seconds * 1000 + LATE) : 0;
    } else if (tool === "CronDelete") {
      this.#keep(this.#open.filter(([id]) => id !== input.id));
    } else {
      const words = content?.map((part) =>
        part.type === "content" && "text" in part.content ? part.content.text : "",
      );
      const id = /\b(?:job|task) (\w+)/.exec(words?.join("") ?? "")?.[1] ?? toolCallId;
      const once = input.recurring === false ? nextOf(String(input.cron)) : undefined;
      this.#keep([...this.#open, [id, once === undefined ? Date.now() + LONGEST : once + LATE]]);
    }
  }

  get #open() {
    return Object.entries(this.#tasks).filter(([, until]) => until > Date.now());
  }

  #keep(tasks: [id: string, until: number][]): void {
    this.#tasks = Object.fromEntries(tasks);
    this.#onTasks(this.#tasks);
  }
}

/** When a cron line with a plain minute and hour, as one for a single time has, is next. Undefined for any other. */
function nextOf(cron: string): number | undefined {
  const [minute, hour, day, month] = cron.trim().split(/\s+/);
  if (![minute, hour].every((part) => /^\d+$/.test(part ?? ""))) return undefined;
  const at = new Date();
  at.setHours(Number(hour), Number(minute), 0, 0);
  if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
  const fits = (part: string | undefined, now: number) => part === "*" || Number(part) === now;
  for (let days = 0; days < 366; days++, at.setDate(at.getDate() + 1))
    if (fits(day, at.getDate()) && fits(month, at.getMonth() + 1)) return at.getTime();
  return undefined;
}
