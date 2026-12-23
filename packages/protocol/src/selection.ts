/** Text the person selected in a terminal and sends with a prompt. `title` is the terminal's. */
type TerminalSelection = { title: string; text: string };
/**
 * The same from a file: the numbers of its first and its last line, where they are known. `diff`: what was changed is
 * among them, so each begins with a sign, as in a patch.
 */
export type FileSelection = {
  path: string;
  lines?: readonly [number, number] | undefined;
  diff?: boolean | undefined;
  text: string;
};
/** The same from what was said in the chat. */
type ChatSelection = { from: "chat"; text: string };
export type SentSelection = TerminalSelection | FileSelection | ChatSelection;

const TERMINAL = /^<terminal-selection title="([^"\n]*)">\n([\s\S]*)\n<\/terminal-selection>$/;
const FILE = /^<file-selection path="([^"\n]*)"(?: lines="(\d+)-(\d+)")?( diff)?>\n([\s\S]*)\n<\/file-selection>$/;
const CHAT = /^<chat-selection>\n([\s\S]*)\n<\/chat-selection>$/;

/** As the agent reads it: a text of its own in the prompt. Nothing in it can end it early. */
export function writeSelection(selection: SentSelection): string {
  if ("title" in selection) {
    const { title, text } = selection;
    return written("terminal-selection", ` title="${title.replace(/["<>\s]+/g, " ")}"`, text);
  }
  if ("from" in selection) return written("chat-selection", "", selection.text);
  const { path, lines, diff, text } = selection;
  const where = path.replace(/[%"<>\r\n]/g, encodeURIComponent);
  return written(
    "file-selection",
    ` path="${where}"${lines ? ` lines="${lines.join("-")}"` : ""}${diff ? " diff" : ""}`,
    text,
  );
}

const written = (tag: string, about: string, text: string) =>
  `<${tag}${about}>\n${text.replaceAll(`</${tag}`, `<\\/${tag}`)}\n</${tag}>`;
const read = (tag: string, text: string) => text.replaceAll(`<\\/${tag}`, `</${tag}`);

/** Undefined for any other text. */
export function readSelection(from: string): SentSelection | undefined {
  const [, title, printed] = TERMINAL.exec(from) ?? [];
  if (title !== undefined && printed !== undefined) return { title, text: read("terminal-selection", printed) };
  const said = CHAT.exec(from)?.[1];
  if (said !== undefined) return { from: "chat", text: read("chat-selection", said) };
  const [, path, first, last, diff, text] = FILE.exec(from) ?? [];
  if (path === undefined || text === undefined) return undefined;
  return {
    path: path.replace(/%(?:25|22|3C|3E|0D|0A)/g, decodeURIComponent),
    ...(first && last && { lines: [Number(first), Number(last)] as const }),
    ...(diff && { diff: true }),
    text: read("file-selection", text),
  };
}

/** The terminal's title, the file's own name, or the first line of what was said. */
export function nameOfSelection(selection: SentSelection): string {
  if ("title" in selection) return selection.title;
  if ("from" in selection) return selection.text.trim().split("\n", 1)[0]!;
  return selection.path.split(/[\\/]/).at(-1)!;
}
