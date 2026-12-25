import { z } from "zod";

/** Of a day, as clocks show it: 09:05. */
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "A time is like 09:05");

const repeat = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("once"), date: z.iso.date(), time: clock }),
  /** `minute`: of every hour. */
  z.object({ kind: z.literal("hourly"), minute: z.number().int().min(0).max(59) }),
  /** `days`: 1 is Monday, 7 is Sunday. */
  z.object({
    kind: z.literal("daily"),
    days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
    time: clock,
  }),
]);
export type Repeat = z.infer<typeof repeat>;

const isZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/** What the person says of a task. */
export const scheduledConfig = z.object({
  name: z.string().trim().min(1).max(100),
  /** What the agent is asked each time. */
  text: z.string().trim().min(1).max(20_000),
  when: repeat,
  /** The time zone those clocks are in, such as Europe/Berlin. */
  zone: z.string().max(100).refine(isZone, "There is no such time zone"),
  agent: z.string().min(1).max(200),
  /** The folder it works in. Without one each run gets an empty one of its own. */
  cwd: z.string().min(1).max(4000).optional(),
  /** `never`: it only reads. `ask`: the person is asked before it changes anything. */
  changes: z.enum(["never", "ask", "allowed"]),
});
export type ScheduledConfig = z.infer<typeof scheduledConfig>;

/** Something the person allowed for all runs of a task. `text`: as they read it. */
export type Allowance = { id: string; text: string };

/** `skipped`: the one before was not over yet, so it never began. */
type RunState = "running" | "done" | "failed" | "stopped" | "skipped";

export type ScheduledRun = {
  id: string;
  /** The chat it is. Not there when it never began. */
  sessionId?: string | undefined;
  at: number;
  /** When it was to begin, if that was long before: the computer slept or was off. */
  due?: number | undefined;
  endedAt?: number | undefined;
  state: RunState;
  /** The beginning of what came of it, or why nothing did, in plain words. */
  said?: string | undefined;
  /** The agent found nothing the person would want to know. */
  quiet?: true | undefined;
  /** The person has looked at it. */
  seen?: true | undefined;
};

export type ScheduledTask = ScheduledConfig & {
  id: string;
  createdAt: number;
  /** When it runs next. Not there once it is over, or while it is paused. */
  next?: number | undefined;
  /** By whom: the person, or Veynode after several runs in a row that failed. */
  paused?: "person" | "failures" | undefined;
  allowed: Allowance[];
  /** The newest first. */
  runs: ScheduledRun[];
};

/** The option of a question in a run that allows the same for all runs of its task. */
export const ALWAYS_FOR_TASK = "veynode-always-for-task";

const DAYS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];

/** As a person says it: Weekdays at 09:00. `write`: a time of it another way. */
export function repeatText(when: Repeat, write = (time: string): string => time): string {
  if (when.kind === "once") return `Once on ${when.date} at ${write(when.time)}`;
  if (when.kind === "hourly")
    return when.minute === 0 ? "Every hour" : `Every hour at :${String(when.minute).padStart(2, "0")}`;
  const days = [...new Set(when.days)].toSorted((a, b) => a - b);
  const which =
    days.length === 7
      ? "Every day"
      : days.join() === "1,2,3,4,5"
        ? "Weekdays"
        : days.map((day) => DAYS[day - 1]).join(", ");
  return `${which} at ${write(when.time)}`;
}
