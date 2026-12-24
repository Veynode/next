import type { Repeat } from "@veynode/protocol";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** What the clocks of a zone show, as if that were UTC. */
function clockOf(at: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    ...{ year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" },
  }).formatToParts(at);
  const of = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(of("year"), of("month") - 1, of("day"), of("hour"), of("minute"), of("second"));
}

/** When the clocks of a zone show that. */
function whenShown(clock: number, zone: string): number {
  const near = clock - (clockOf(clock, zone) - clock);
  // Again from there: the clocks may be changed between the two.
  return clock - (clockOf(near, zone) - near);
}

const msOf = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * HOUR + minutes * MINUTE;
};

/** When it is due for the first time after `after`, or undefined when it is not any more. */
export function nextRun(when: Repeat, zone: string, after: number): number | undefined {
  if (when.kind === "once") {
    const at = whenShown(Date.parse(when.date) + msOf(when.time), zone);
    return at > after ? at : undefined;
  }
  if (when.kind === "hourly") {
    const second = Math.floor(after / 1000) * 1000;
    // Not every zone is whole hours away from UTC.
    const shown = (((clockOf(second, zone) - second) % HOUR) + second) % HOUR;
    const left = (when.minute * MINUTE - shown + 2 * HOUR) % HOUR;
    return second + (left === 0 ? HOUR : left);
  }
  const today = Math.floor(clockOf(after, zone) / DAY) * DAY;
  for (let day = today; day <= today + 7 * DAY; day += DAY) {
    if (!when.days.includes(new Date(day).getUTCDay() || 7)) continue;
    const at = whenShown(day + msOf(when.time), zone);
    if (at > after) return at;
  }
  return undefined;
}
