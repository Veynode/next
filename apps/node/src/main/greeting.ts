/** The bot of the logo, shown when Veynode starts: a letter is a pixel, and two rows of them make a line. */
const PIXELS = [
  "..........LL......",
  "..........LL......",
  ".........D........",
  "........DD........",
  "...BBBBBBBBBBBB...",
  ".BBBBBBBBBBBBBBBB.",
  ".BHHBBBBBBBBBBBBB.",
  "BBHBKKKKKKKKKKBBBB",
  "BBBKKKKKKKKKKKKBBB",
  "BBBKKKWKKKKWKKKBBB",
  "BBBKKKWKKKKWKKKBBB",
  "BBBKKKWKKKKWKKKBBB",
  "BBBKPPKKKKKKPPKBBB",
  ".BBBKKKKKKKKKKBBB.",
  ".BBBBBBBBBBBBBBBB.",
  "...BBBBBBBBBBBB...",
];
/** Of the 256 colours that every terminal with colours has. */
const COLORS: Record<string, number> = { B: 33, D: 26, H: 117, K: 234, L: 153, P: 132, W: 231 };
const WIDTH = PIXELS[0]!.length;
const MARGIN = 2;
const GAP = 3;

function half(top: number | undefined, bottom: number | undefined): string {
  if (top === undefined && bottom === undefined) return " ";
  if (top === undefined) return `\x1b[38;5;${bottom}m▄\x1b[0m`;
  if (bottom === undefined) return `\x1b[38;5;${top}m▀\x1b[0m`;
  return `\x1b[38;5;${top};48;5;${bottom}m▀\x1b[0m`;
}

function picture(): string[] {
  const lines: string[] = [];
  for (let y = 0; y < PIXELS.length; y += 2)
    lines.push([...PIXELS[y]!].map((top, x) => half(COLORS[top], COLORS[PIXELS[y + 1]![x]!])).join(""));
  return lines;
}

/** The words beside the picture, or under it where they are too long: an address that is cut in two opens nothing. */
export function besidePicture(words: string, columns: number): string {
  const said = words.split("\n");
  const drawn = picture().map((line) => " ".repeat(MARGIN) + line);
  if (columns < MARGIN + WIDTH) return words;
  if (Math.max(...said.map((line) => line.length)) > columns - MARGIN - WIDTH - GAP || said.length > drawn.length)
    return ["", ...drawn, "", ...said].join("\n");
  const first = Math.floor((drawn.length - said.length) / 2);
  const lines = drawn.map((line, i) => (said[i - first] ? line + " ".repeat(GAP) + said[i - first] : line));
  return ["", ...lines, ""].join("\n");
}

/** Only for a person who looks at it: a script, a log and a terminal without colours get the words alone. */
export function greet(words: string): string {
  const { isTTY, columns } = process.stdout;
  const isPlain = !isTTY || process.env.NO_COLOR || process.env.TERM === "dumb";
  return isPlain ? words : besidePicture(words, columns);
}
