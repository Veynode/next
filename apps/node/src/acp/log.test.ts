import { expect, test } from "bun:test";
import type { SessionEntry, SessionEvent, SessionUpdate } from "@veynode/protocol";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Log } from "./log";
import { logAfter, logBefore } from "./parts";

const call = (toolCallId: string, status: "in_progress" | "completed"): SessionEntry => ({
  type: "update",
  update: {
    sessionUpdate: status === "completed" ? "tool_call_update" : "tool_call",
    toolCallId,
    status,
    ...(status === "completed" && { content: [{ type: "diff", path: "/w/a.ts", oldText: "a", newText: toolCallId }] }),
  } as SessionUpdate,
});

test("a log is the same from the disk as while it was written, and has all of a call that ended long ago", () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-log-"));
  try {
    const path = join(home, "events.jsonl");
    const written = new Log(path);
    const events: SessionEvent[] = [];
    const say = (entry: SessionEntry) => {
      const event = { seq: events.length + 1, at: events.length, ...entry };
      events.push(event);
      written.add(event);
      written.write();
    };
    say(call("background", "in_progress"));
    for (let turn = 0; turn < 300; turn++) {
      say({ type: "prompt", content: [{ type: "text", text: `${turn}` }] });
      say(call(`t${turn}`, "in_progress"));
      if (turn === 20) say(call("background", "completed"));
      say(call(`t${turn}`, "completed"));
      say({ type: "turn_end", stopReason: "end_turn" });
    }
    const about = (id: string) =>
      events.filter(
        (event) => event.type === "update" && "toolCallId" in event.update && event.update.toolCallId === id,
      );
    for (const log of [written, new Log(path)]) {
      expect([...log.entries()]).toEqual(events);
      for (const id of ["background", "t0", "t150", "t299"]) expect(log.about(id)).toEqual(about(id));
      expect([...log.changes()].map(([first]) => first)).toHaveLength(301);
      const { events: last, earlier } = logAfter(log, { after: 0, part: {} });
      expect(last.at(-1)?.seq).toBe(events.length);
      // It ends the call that began before all others, so what is before it goes with what is after.
      expect(logBefore(log, earlier!.seq).events[0]?.seq).toBe(1);
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
