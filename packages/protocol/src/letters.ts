/**
 * What the agent of one chat writes into another, as a text of its own in a prompt. `began`: it only says who began the
 * chat, whose first words are beside it. `done` and those after it come by themselves, when the chat that was asked
 * stops working.
 */
const LETTERS = ["began", "message", "done", "failed", "stopped", "waiting"] as const;
export type Letter = {
  kind: (typeof LETTERS)[number];
  /** The id of the chat it is from. */
  chat: string;
  /** Its agent and its title. */
  from: string;
  text: string;
};

const TAG = "veynode-letter";
/** Each in a text, wherever it stands on a line of its own. */
export const LETTER = new RegExp(
  `^<${TAG} kind="(${LETTERS.join("|")})" chat="([\\w-]+)" from="([^"\\n]*)">\\n([\\s\\S]*?)\\n</${TAG}>\\s*`,
  "gm",
);

/** Nothing in it can end it early. */
export const writeLetter = ({ kind, chat, from, text }: Letter): string =>
  `<${TAG} kind="${kind}" chat="${chat}" from="${from.replace(/["<>\s]+/g, " ").trim()}">\n${text.replaceAll(`</${TAG}`, `<\\/${TAG}`)}\n</${TAG}>`;

/** Undefined for any other text. */
export function readLetter(text: string): Letter | undefined {
  const [whole, kind, chat, from, inside] = new RegExp(LETTER.source).exec(text) ?? [];
  if (whole === undefined || whole.length !== text.length) return undefined;
  return { kind: kind as Letter["kind"], chat: chat!, from: from!, text: inside!.replaceAll(`<\\/${TAG}`, `</${TAG}`) };
}
