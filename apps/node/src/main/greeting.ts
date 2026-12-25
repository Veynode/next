/** The small computer of the logo, shown when Veynode starts: a letter is a pixel, and two rows of them make a line. */
const PIXELS = [
  "..........LL......",
  "..........LL......",
  ".........D........",
  "..CCCCCCCCCCCCCC..",
  ".CHHCCCCCCCCCCCCC.",
  ".CHCKKKKKKKKKKCCC.",
  ".CCKKKKKKKKKKKKCC.",
  ".CCKKKWKKKKWKKKCC.",
  ".CCKKKWKKKKWKKKCC.",
  ".CCKKKWKKKKWKKKCC.",
  ".CCKPPKKWWKKPPKCC.",
  ".CCCKKKKKKKKKKCCC.",
  ".CCCCCCCCCCCCCCCC.",
  ".CCLCCCCCCCKKKCCC.",
  ".DDDDDDDDDDDDDDDD.",
  "..DDDDDDDDDDDDDD..",
];
/** Of the 256 colours that every terminal with colours has. */
const COLORS: Record<string, number> = { C: 223, D: 179, H: 231, K: 17, L: 208, P: 210, W: 231 };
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
  if (
    Math.max(...said.map((line) => Bun.stripANSI(line).length)) > columns - MARGIN - WIDTH - GAP ||
    said.length > drawn.length
  )
    return ["", ...drawn, "", ...said].join("\n");
  const first = Math.floor((drawn.length - said.length) / 2);
  const lines = drawn.map((line, i) => (said[i - first] ? line + " ".repeat(GAP) + said[i - first] : line));
  return ["", ...lines, ""].join("\n");
}

/** A command, and in a few words what it is for. */
export type Hint = [command: string, use: string];

/**
 * What a person sees who has typed `vn`: few words, as nobody reads many. The address is under all of it, as it is long.
 * `more`: what has to be said besides.
 */
export function welcome(title: string, hints: Hint[], page: string, more: string[], columns: number): string {
  const width = Math.max(...hints.map(([command]) => command.length));
  const words = [
    `\x1b[1m${title}\x1b[0m`,
    "",
    ...hints.map(([command, use]) => `\x1b[36m${command.padEnd(width)}\x1b[0m  ${use}`),
  ];
  const under = [page, ...more].map((line) => " ".repeat(MARGIN) + line);
  return `${besidePicture(words.join("\n"), columns).trimEnd()}\n\n${under.join("\n")}\n`;
}

/** Whether what is written here may have colours. */
export const hasColors = (): boolean => process.stdout.isTTY && !process.env.NO_COLOR && process.env.TERM !== "dumb";

/** Only for a person who looks at it: a script, a log and a terminal without colours get the words alone. */
export function greet(words: string): string {
  return hasColors() ? besidePicture(words, process.stdout.columns) : words;
}
