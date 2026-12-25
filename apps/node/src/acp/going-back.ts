import type { AnyMessage, SessionUpdate } from "@agentclientprotocol/sdk";
import type { ContentBlock, SessionEvent } from "@veynode/protocol";

import type { BackTo } from "../store/session-store";

/** Enough to know a message by. */
const MOST_WORDS = 2000;
/** What was missed goes before the person's words. */
const CONTEXT = "<veynode_context>";

/** Not in the stable part of ACP yet, as `session/fork` and `session/rewind`, which take one. */
export type Cursor = {
  sessionUpdate: "cursor_update";
  cursorId: string;
  capabilities?: { fork?: object | null; rewind?: object | null } | null;
  anchor?: { type: string; messageId?: string; position: string } | null;
};

/** Takes these out before the SDK turns them away as unknown, and the word that the agent went back as it was asked to. */
export function withoutCursors(onCursor: (sessionId: string, cursor: Cursor) => void) {
  return new TransformStream<AnyMessage, AnyMessage>({
    transform(message, controller) {
      type Told = { sessionId: string; update?: Cursor | { sessionUpdate: "session_rewound" } };
      const { sessionId, update } = ("params" in message ? (message.params ?? {}) : {}) as Told;
      if (update?.sessionUpdate === "cursor_update") onCursor(sessionId, update);
      else if (update?.sessionUpdate !== "session_rewound") controller.enqueue(message);
    },
  });
}

/** What an agent says of a session as it reads it out again. */
export type Replay = (SessionUpdate | Cursor)[];

const beginningOf = (content: ContentBlock[]): string =>
  (content.find((block) => block.type === "text")?.text ?? "").trim().slice(0, MOST_WORDS);

/** How an agent finds the prompt with this number again, among all there are. Undefined for one without words. */
export function backTo(prompts: Iterable<SessionEvent>, seq: number): BackTo | undefined {
  const all = [...prompts].flatMap((event) =>
    event.type === "prompt" && !event.again ? [{ seq: event.seq, words: beginningOf(event.content) }] : [],
  );
  const words = all.find((one) => one.seq === seq)?.words;
  if (!words) return undefined;
  const same = all.filter((one) => one.words.startsWith(words));
  return { seq, words, after: same.filter((one) => one.seq > seq).length, all: same.length };
}

/**
 * The place before that message. Undefined: the agent has none there, as before its first message, or nobody can say for
 * sure which one it is, as the agent has another number of those that begin like it.
 */
export function cursorBefore(replay: Replay, { words, after, all }: BackTo): Cursor | undefined {
  const messages = new Map<unknown, string>();
  for (const update of replay) {
    if (update.sessionUpdate !== "user_message_chunk" || update.content.type !== "text") continue;
    const text = update.content.text.trim();
    // Without an id each is a message of its own, and has no place.
    const id = update.messageId ?? update;
    if (!messages.has(id) && !text.startsWith(CONTEXT)) messages.set(id, text);
  }
  const same = [...messages].filter(([, text]) => text.startsWith(words));
  if (same.length !== all) return undefined;
  const [id] = same.at(-1 - after)!;
  return replay.find(
    (update): update is Cursor =>
      update.sessionUpdate === "cursor_update" &&
      update.anchor?.position === "before" &&
      update.anchor.messageId === id &&
      Boolean(update.capabilities?.rewind ?? update.capabilities?.fork),
  );
}
