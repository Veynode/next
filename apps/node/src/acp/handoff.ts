import type { ContentBlock, PromptContent, SessionEvent } from "@veynode/protocol";
import { beginning } from "@veynode/protocol/printed";

import { isOfSubagent } from "./session-state";

/**
 * As much of a conversation goes along with a prompt, in characters. The steps are most of a long one and tell the
 * least, so what was said comes first: the person's words up to the first number, with the agent's up to the second,
 * and the steps in what is left. Of each the last ones.
 */
const ROOM = { Person: 30_000, Agent: 50_000, Step: 60_000 };
/** Of a longer message in such a one, a pasted log for example, the beginning and the end. */
const LONGEST_WORDS = 6000;
/** A command or a title can be a whole script. */
const LONGEST_STEP = 300;
export const LEFT_OUT = "…";

type Part = { by: keyof typeof ROOM; text: string };
/** Puts a file where the agent may read it, and says where that is. */
type Keep = (file: Extract<PromptContent, { type: "file" }>) => string;

/**
 * What an agent has not seen of a conversation, for it to go on from there: what was said and which steps were taken,
 * without what those brought back. Undefined when that is nothing. Pictures are files for it, and so is all of a
 * conversation that is too long to go along.
 */
export function handoff(events: Iterable<SessionEvent>, keep: Keep): ContentBlock | undefined {
  const told = transcriptOf(events, keep);
  if (!told) return undefined;
  const said = [
    "You take over a conversation from another agent. This is the part of it that you have not seen, for you to know and use as if you had been there: what was said, and the steps the agent took, without what they returned. The folder is as it left it.",
    told.file !== undefined &&
      `It is too long to be here whole: ${LEFT_OUT} is where older steps, or older words, are left out. All of it is in ${told.file}, to look up what you need and do not find here.`,
    "The requests in it are done. Answer the person's message outside of it, from what you know by it.",
    "",
    told.text,
  ];
  return {
    type: "text",
    text: `<veynode_context>\n${said.filter((line) => line !== false).join("\n")}\n</veynode_context>`,
  };
}

type Transcript = {
  text: string;
  /** It was too long: `LEFT_OUT` is in it where something is missing, and here is all of it. */
  file?: string;
};

/**
 * What was said in a conversation and which steps were taken. `share`: of the room there is. `picture`: what stands for
 * one, if it is not kept.
 */
export function transcriptOf(
  events: Iterable<SessionEvent>,
  keep: Keep,
  { share = 1, picture = keep }: { share?: number; picture?: Keep } = {},
): Transcript | undefined {
  const parts = partsOf(events, picture);
  if (parts.length === 0) return undefined;
  const all = parts.map(written).join("\n\n");
  if (all.length <= ROOM.Step * share) return { text: all };
  const file = keep({ type: "file", name: "conversation.md", data: Buffer.from(all).toString("base64") });
  return { text: shortenedTo(parts, share), file };
}

const written = ({ by, text }: Part) => (by === "Step" ? `- ${text}` : `${by}:\n${text}`);

/** The parts there is `ROOM` for, in their order. */
function shortenedTo(parts: Part[], share: number): string {
  const lines = parts.map(({ by, text }) => {
    const half = LONGEST_WORDS / 2;
    const isLong = text.length > LONGEST_WORDS;
    const end = text.slice(-half).replace(/^[\udc00-\udfff]/, "");
    return written({ by, text: isLong ? `${beginning(text, half)}\n${LEFT_OUT}\n${end}` : text });
  });
  const chosen = new Set<number>();
  let used = 0;
  for (const by of ["Person", "Agent", "Step"] as const)
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i]!.by !== by) continue;
      const length = lines[i]!.length + 2;
      if (used + length > ROOM[by] * share) break;
      used += length;
      chosen.add(i);
    }
  return lines
    .flatMap((line, i) => (chosen.has(i) ? [line] : i === 0 || chosen.has(i - 1) ? [LEFT_OUT] : []))
    .join("\n\n");
}

function partsOf(events: Iterable<SessionEvent>, keep: Keep): Part[] {
  const parts: Part[] = [];
  const steps = new Map<string, { part: Part; title: string }>();
  /** The words come a few letters at a time. */
  let open: { part: Part; id: string | null | undefined } | undefined;
  const add = (by: Part["by"], text: string): Part => {
    const part = { by, text };
    parts.push(part);
    open = undefined;
    return part;
  };
  for (const event of events) {
    if (event.type === "prompt") {
      const text = event.content
        .map((block) => wordsOf(block, keep))
        .filter(Boolean)
        .join("\n");
      if (text) add("Person", text);
    } else if (event.type === "question") add("Agent", event.message);
    else if (event.type === "answer" && event.answer.kind === "form")
      add("Person", Object.values(event.answer.content).flat().join(", "));
    else if (event.type === "turn_end" && event.stopReason === "cancelled") add("Step", "The person stopped the agent");
    else if (event.type === "error") add("Step", `The agent failed: ${shortened(event.message)}`);
    // What comes after it is another message.
    if (event.type === "turn_end") open = undefined;
    if (event.type !== "update" || isOfSubagent(event.update)) continue;
    const { update } = event;
    if (update.sessionUpdate === "agent_message_chunk") {
      const text = wordsOf(update.content, keep);
      const { messageId } = update;
      if (open && (!messageId || !open.id || open.id === messageId)) open.part.text += text;
      else if (text) open = { part: add("Agent", text), id: messageId };
    } else if (update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update") {
      const { toolCallId, title, status } = update;
      const known = steps.get(toolCallId);
      const step = known ?? { part: add("Step", ""), title: "A tool" };
      steps.set(toolCallId, step);
      if (title) step.title = shortened(title);
      if (title || !known || status === "failed")
        step.part.text = status === "failed" ? `${step.title} (failed)` : step.title;
    }
  }
  return parts;
}

function wordsOf(block: ContentBlock, keep: Keep): string {
  if (block.type === "text") return block.text;
  if (block.type === "resource_link") return `[File: ${block.uri}]`;
  if (block.type !== "image") return "";
  const { data, mimeType } = block;
  // `image/svg+xml` is an `svg`.
  const [, ending = "png"] = /^image\/(\w+)/.exec(mimeType) ?? [];
  return `[Picture: ${keep({ type: "file", name: `picture.${ending}`, mimeType, data })}]`;
}

function shortened(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > LONGEST_STEP ? `${beginning(line, LONGEST_STEP)}…` : line;
}
