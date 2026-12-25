import { metaOf, type SessionEntry } from "@veynode/protocol";

import { type Hidden, HiddenInPieces } from "../bench/hidden";
import { outputOf, thoughtOf } from "./live-log";
import { parentOf } from "./outline";

/** An agent that says nothing for this long is not in the middle of a word. */
const PAUSE_MS = 1000;

type Update = Extract<SessionEntry, { type: "update" }>["update"];
/**
 * `of`: the text it goes on with. `beside`: of texts with the same, only one goes on at a time. `more`: all that it says
 * is this piece.
 */
type Piece = { of: string; beside: string; text: string; more: boolean; with: (text: string) => SessionEntry };
type Text = { piece: Piece; pieces: HiddenInPieces };

/**
 * Takes the secrets of a session out of what comes to its log, also one that an agent says in pieces. What may be the
 * beginning of one waits for the next piece, for what else is said, or for a pause.
 */
export class Pieces {
  readonly #texts = new Map<string, Text>();
  #pause: Timer | undefined;

  constructor(
    private readonly hidden: () => Hidden,
    private readonly tell: (entry: SessionEntry) => void,
  ) {}

  add(entry: SessionEntry): void {
    const hidden = this.hidden();
    if (hidden.longest === 0) return this.tell(entry);
    const piece = entry.type === "update" ? pieceIn(entry.update) : undefined;
    // What goes on beside it is not cut by it. All else comes after what was said before.
    this.#let(({ of, beside }) => of !== piece?.of && (!piece?.more || beside === piece.beside));
    if (!piece) {
      if (entry.type !== "update") this.#texts.clear();
      return this.tell(hidden.clean(entry));
    }
    const { pieces } = this.#texts.get(piece.of) ?? { pieces: new HiddenInPieces(hidden) };
    this.#texts.set(piece.of, { piece, pieces });
    let text = pieces.add(piece.text);
    if (!piece.more) text += pieces.rest();
    if (text !== "" || !piece.more) this.tell(hidden.clean(piece.with(text)));
    clearTimeout(this.#pause);
    this.#pause = setTimeout(() => this.flush(), PAUSE_MS).unref();
  }

  /** Tells what is held back. */
  flush(): void {
    clearTimeout(this.#pause);
    this.#let(() => true);
  }

  #let(which: (piece: Piece) => boolean): void {
    for (const { piece, pieces } of this.#texts.values()) {
      if (!which(piece)) continue;
      const text = pieces.rest();
      if (text !== "") this.tell(this.hidden().clean(piece.with(text)));
    }
  }
}

function pieceIn(update: Update): Piece | undefined {
  if (update.sessionUpdate === "agent_message_chunk" || update.sessionUpdate === "agent_thought_chunk") {
    const { content, messageId } = update;
    if (content.type !== "text") return undefined;
    const beside = thoughtOf(parentOf(update));
    return {
      of: `${update.sessionUpdate} ${messageId ?? ""} ${beside}`,
      beside,
      text: content.text,
      more: true,
      with: (text) => ({ type: "update", update: { ...update, content: { ...content, text } } }),
    };
  }
  if (update.sessionUpdate !== "tool_call_update") return undefined;
  const { sessionUpdate: _, toolCallId, _meta, ...said } = update;
  const { terminal_output_delta: delta, terminal_exit } = metaOf(_meta);
  if (!delta) return undefined;
  const of = outputOf(toolCallId);
  return {
    ...{ of, beside: of, text: delta.data },
    more: !terminal_exit && Object.values(said).every((one) => one == null),
    with: (data) => ({
      type: "update",
      update: { ...update, _meta: { ..._meta, terminal_output_delta: { ...delta, data } } },
    }),
  };
}
