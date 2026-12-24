import type { Earlier, LaterPart, LogPart, Params, SessionEvent } from "@veynode/protocol";

import type { Log } from "./log";
import { callIn, changedIn, earlierOf, joined, outline } from "./outline";

/**
 * So many entries are a part of a log, or some more. A page puts all it has together again for every few words that
 * come, so this is also how much a phone has to do then. They are some ten screens of it.
 */
const PART = 600;
/**
 * But all that is done between two texts is one row. So one of the places where a part may begin counts for no more than
 * so many entries, or the part may be shorter than the screen that it has to fill. A part of so many times its size
 * will do anyway.
 */
const PLACE = 30;
const TIMES = 5;
/** With fewer places than this it may still not fill the screen, and is up to twice as long. */
const FEW = 16;

/** What a page that has the log up to `after` gets, and with `part` no more than it needs. */
export function logAfter(log: Log, { after, at, part }: Omit<Params<"session/open">, "sessionId">): LogPart {
  // The log of a computer that was put back to a day before is another one: shorter, or with other entries since then.
  const isOther = after > log.seq || (at !== undefined && !log.hasTime(at));
  const known = isOther ? 0 : after;
  const start = part ? partStart(log, { from: part.from }) : 0;
  const earlier = earlierThan(log, start);
  // It goes on where the page is.
  if (!earlier || earlier.seq <= known + 1) return { events: joined(newsAfter(log, known)) };
  return { events: joined(outline([...log.entries(start)], 0)), earlier };
}

/** What `outline` has of all after `after`. Of what is before that only what it goes by is read. */
function newsAfter(log: Log, after: number): SessionEvent[] {
  const start = log.indexOf(after + 1);
  const news = [...log.entries(start)];
  const about = earlierOf(log, news, after + 1);
  const first = about.reduce((least, { seq }) => Math.min(least, seq), after + 1);
  // They may have ended with the turn.
  const ends = log.only(["turn_end", "error"], log.indexOf(first), start);
  return outline([...[...about, ...ends].sort((a, b) => a.seq - b.seq), ...news], after);
}

/**
 * The part of the log that ends before the entry `before`. What was answered later in it goes with it: a page that has
 * not all of what comes after the part does not know that.
 */
export function logBefore(log: Log, before: number): LogPart {
  const end = log.indexOf(before);
  const start = partStart(log, { end });
  const part = [...log.entries(start, end)];
  const asked = new Set(
    part.flatMap((event) => ("requestId" in event ? [event.requestId] : event.type === "app" ? [event.app.id] : [])),
  );
  const answers: SessionEvent[] = [];
  for (let i = end; i < log.length; i++) {
    if (log.reachOf(i) >= end || !(log.is(i, "answer") || log.is(i, "app_result"))) continue;
    const event = log.at(i);
    if (
      (event.type === "answer" && asked.has(event.requestId)) ||
      (event.type === "app_result" && asked.has(event.appId))
    )
      answers.push(event);
  }
  return { events: joined(outline([...part, ...answers], 0)), earlier: earlierThan(log, start) };
}

/**
 * The part of the log that begins with the entry `from`, up to where another one may begin. How the plan in it is by now
 * goes with it: the later parts may only change it, and the page has it here.
 */
export function logFrom(log: Log, from: number): LaterPart {
  const start = log.indexOf(from);
  /** Where another one may begin: nothing from there on is about something before. */
  const starts = new Set<number>();
  let about = log.awaited;
  for (let i = log.length - 1; i > start; i--) {
    about = Math.min(about, log.reachOf(i));
    if (about >= i && log.is(i, "start")) starts.add(i);
  }
  let end = start + 1;
  for (let count = 1; end < log.length; end++) {
    if (count >= PART && starts.has(end)) break;
    if (!log.is(end, "more")) count++;
  }
  const part = [...log.entries(start, end)];
  const plan = log.last(["plan", "prompt"], end);
  if (plan !== undefined && plan >= start && log.is(plan, "plan")) {
    let next = end;
    let last: number | undefined;
    for (; next < log.length && !log.is(next, "prompt"); next++) if (log.is(next, "plan")) last = next;
    if (last !== undefined) part.push(log.at(last));
  }
  return { events: joined(outline(part, 0)), later: earlierThan(log, end) };
}

/** Of all before that entry only what is about one thing: see `session/pick`. */
export function pick(log: Log, { before, what }: Omit<Params<"session/pick">, "sessionId">): SessionEvent[] {
  const end = log.indexOf(before);
  if (what === "pictures") {
    const all = [...log.only(["picture"], 0, end)];
    // One in a step is where the step began.
    const calls = new Set(all.flatMap((event) => callIn(event)?.toolCallId ?? []));
    const steps = [...calls].flatMap((id) => outline(log.about(id), 0));
    return [...all.filter((event) => !callIn(event)), ...steps].sort((a, b) => a.seq - b.seq);
  }
  // Without the agent's calls, which say no more about them.
  if (what === "apps") return [...log.only(["app", "app_result"], 0, end)];
  const edits: SessionEvent[][] = [];
  // One call after the other, as there is no room for all that they wrote.
  for (const call of log.changes(end)) if (changedIn(call).length > 0) edits.push(outline(call, 0));
  return edits.flat().sort((a, b) => a.seq - b.seq);
}

/** Where the part that ends before `end` begins, with `from` and all after it. 0: with the log. */
export function partStart(
  log: Log,
  { end = log.length, from = Infinity, size = PART }: { end?: number; from?: number | undefined; size?: number },
): number {
  /** The first entry that one of those from here on is about. */
  let about = log.awaited;
  let count = 0;
  let places = 0;
  for (let i = log.length - 1; i > 0; i--) {
    about = Math.min(about, log.reachOf(i));
    if (i >= end) continue;
    const isStart = log.is(i, "start");
    if (!log.is(i, "more")) count++;
    if (isStart) places++;
    if (count < size || (places < size / PLACE && count < (places < FEW ? 2 : 1) * TIMES * size)) continue;
    if (about >= i && isStart && log.seqOf(i) <= from) return i;
  }
  return 0;
}

/** What a page has to know of what is before the entry there. */
function earlierThan(log: Log, start: number): Earlier | undefined {
  if (start === 0 || start >= log.length) return undefined;
  const apps = new Map(log.appsBefore(start).map(({ title, server }) => [title, server]));
  const turn = log.last(["prompt", "turn_end", "error"], start);
  const prompt = log.last(["prompt"], start);
  return {
    seq: log.seqOf(start),
    at: log.timeOf(start),
    running: turn !== undefined && log.is(turn, "prompt"),
    promptAt: prompt === undefined ? undefined : log.timeOf(prompt),
    ...(apps.size > 0 && { apps: [...apps] }),
  };
}
