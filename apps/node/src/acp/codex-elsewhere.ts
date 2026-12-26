import { open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import type { Elsewhere } from "./claude-elsewhere";

const codexSessions = (): string => join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "sessions");

const DAY_MS = 86_400_000;
/** A turn that says nothing for so long may have been cut off: nothing tells of that. */
const SILENT_MS = 10 * 60_000;
/** Read from the end in parts of this size, and no further than so many of them. */
const PART = 256 * 1024;
const MOST_PARTS = 16;
const TURN = /"type":"event_msg","payload":\{"type":"(task_started|task_complete|turn_aborted)"/g;

/** Where the log of each is, once it was found. */
const found = new Map<string, string>();

/** The same as `claudeElsewhere`, from the log that Codex keeps of each session. Who has it open is not said there. */
export async function codexElsewhere(sessionId: string, root = codexSessions()): Promise<Elsewhere | undefined> {
  const path = found.get(sessionId) ?? (await fileOf(sessionId, root));
  if (!path) return undefined;
  found.set(sessionId, path);
  const file = await open(path).catch(() => undefined);
  if (!file) {
    found.delete(sessionId);
    return undefined;
  }
  try {
    const { mtimeMs: changedAt, size } = await file.stat();
    const isSilent = Date.now() - changedAt > SILENT_MS;
    return { changedAt, isOpen: false, works: !isSilent && (await isInTurn(file, size)) };
  } finally {
    await file.close();
  }
}

/** It is in the folder of the day it began, in local time. The id says when that was. */
async function fileOf(sessionId: string, root: string): Promise<string | undefined> {
  const began = parseInt(sessionId.replace("-", "").slice(0, 12), 16);
  for (const at of [began, began - DAY_MS, began + DAY_MS]) {
    const day = new Date(at);
    if (Number.isNaN(day.getTime())) return undefined;
    const two = (n: number) => String(n).padStart(2, "0");
    const folder = join(root, String(day.getFullYear()), two(day.getMonth() + 1), two(day.getDate()));
    const name = (await readdir(folder).catch(() => [])).find((one) => one.endsWith(`${sessionId}.jsonl`));
    if (name) return join(folder, name);
  }
  return undefined;
}

async function isInTurn(file: Awaited<ReturnType<typeof open>>, size: number): Promise<boolean> {
  let after = "";
  for (let i = 0, end = size; i < MOST_PARTS && end > 0; i++) {
    const from = Math.max(0, end - PART);
    const { buffer, bytesRead } = await file.read(Buffer.alloc(end - from), 0, end - from, from);
    const text = buffer.toString("latin1", 0, bytesRead);
    // A line may be cut in two.
    const last = [...(text + after).matchAll(TURN)].at(-1);
    if (last) return last[1] === "task_started";
    after = text.slice(0, 200);
    end = from;
  }
  return false;
}
