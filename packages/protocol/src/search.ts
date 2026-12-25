import type { Session } from "./session";

// Apart from the rest, as `printed.ts` is: only what searches needs it, and the first script of the page has no room.

/** Marks that a letter may have or not, as in é, once they stand by themselves. */
const MARKS = /[\u0300-\u036f]/g;
// oxlint-disable-next-line no-control-regex -- all that has no accents
const ASCII = /^[\0-\x7f]*$/;

/** A text as it is searched: capitals and accents count for nothing. A sigma is another one at the end of a word. */
export const folded = (text: string): string =>
  ASCII.test(text)
    ? text.toLowerCase()
    : text.normalize("NFD").replace(MARKS, "").normalize("NFC").toLowerCase().replace(MARKS, "").replaceAll("ς", "σ");

/** What there is to look for in what the person typed. Each of them has to occur, wherever. */
export const wordsIn = (query: string): string[] => [...new Set(folded(query).split(/\s+/).filter(Boolean))];

/** Where a chat is and who works in it, as far as somebody would look for it. `names`: what else those are called. */
export function aboutChat({ title, cwd, noFolder, agent = "terminal" }: Session, ...names: string[]): string {
  // The home folder is in all of them, and a folder that Veynode made has a name that nobody knows.
  const folder = noFolder ? "" : cwd.replace(/^(?:[a-z]:)?[\\/](?:home|users)[\\/][^\\/]+/i, "");
  return folded([title, folder, agent, ...names].join("\n"));
}

/** A line in pieces: every second one is what was looked for. */
export function marked(line: string, words: string[]): string[] {
  const text = line.normalize("NFC");
  /** For each character of the folded text, where the one it is from begins and ends. */
  const places: [from: number, to: number][] = [];
  let low = "";
  let at = 0;
  for (const letter of text) {
    const now = folded(letter);
    for (let i = 0; i < now.length; i++) places.push([at, at + letter.length]);
    low += now;
    at += letter.length;
  }
  const isFound = Array.from<boolean>({ length: text.length }).fill(false);
  for (const word of words.filter(Boolean))
    for (let i = low.indexOf(word); i >= 0; i = low.indexOf(word, i + word.length))
      isFound.fill(true, places[i]![0], places[i + word.length - 1]![1]);
  const pieces = [""];
  for (let i = 0; i < text.length; i++) {
    if (isFound[i] !== (pieces.length % 2 === 0)) pieces.push("");
    pieces[pieces.length - 1] += text[i]!;
  }
  return pieces;
}
