import { isWhole } from "./paths";

/**
 * The path of the file that a link in Markdown leads to, as it is written there: absolute, or from some folder on. Without
 * the line that agents add to it (`a.ts:12`, `a.ts#L12`). Undefined where it leads elsewhere, such as to the web.
 */
export function linkedFile(href: string): string | undefined {
  if (href.startsWith("//") || (/^[a-z][a-z\d+.-]*:/i.test(href) && !isWhole(href))) return undefined;
  return (
    decoded(
      href
        .slice(0, markAt(href))
        .replace(/\?.*$/s, "")
        .replace(/(:\d+){1,2}$/, ""),
    ) || undefined
  );
}

/** Where the mark of an address begins, as `#L12`: not in the name of a folder, such as `C#/a.cs`. */
function markAt(address: string): number {
  const at = address.startsWith("#") ? 0 : address.indexOf("#", address.lastIndexOf("/") + 1);
  return at === -1 ? address.length : at;
}

/** A file that a link leads to, and the first and the last line that it names. */
export type FileLink = { path: string; lines?: readonly [first: number, last: number] };

/**
 * Reads the address of a file, as agents write it in a link: `a.ts:12`, `a.ts:12:3`, `a.ts:12-20`, `a.ts#L12`,
 * `a.ts#L12-L20`.
 */
export function fileLink(address: string): FileLink | undefined {
  const at = markAt(address);
  const [written, mark] = [address.slice(0, at).replace(/\?.*$/s, ""), address.slice(at + 1)];
  // Decoded before it is taken apart: the colon may be escaped, or `a.ts:` would be a protocol.
  const [, path = "", ...after] = /^(.*?)(?::(\d+)(?::\d+|-(\d+))?)?$/s.exec(decoded(written)) ?? [];
  if (!path) return undefined;
  const [first, last = first] = /^L(\d+)(?:C\d+)?(?:-L?(\d+)(?:C\d+)?)?$/i.exec(mark)?.slice(1) ?? after;
  const [from, to] = [Number(first), Number(last)];
  // There is no line 0.
  return from > 0 && to > 0 ? { path, lines: from > to ? [to, from] : [from, to] } : { path };
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    // A "%" that stands for itself.
    return text;
  }
}

/**
 * The same for a picture that a page may draw without a press. Not of an SVG: a few lines of one can keep a browser busy
 * for good, and so the chat could not be opened again.
 */
export function linkedPicture(address: string): string | undefined {
  const path = linkedFile(address);
  return path !== undefined && /\.(avif|gif|jpe?g|png|webp)$/i.test(path) ? path : undefined;
}

/** Where the links in a Markdown text lead, as they are written. */
export const linksIn = (text: string): string[] =>
  [...text.matchAll(/\]\(\s*(?:<([^<>\n]*)>|((?:[^\s()]|\([^\s()]*\))+))/g)].map(
    ([, quoted, plain]) => quoted ?? plain ?? "",
  );

/** A block of code, up to its end or that of the text. */
const FENCED = /^[ >]*(`{3,}|~{3,})[\s\S]*?(?:\n[ >]*\1|$(?![\s\S]))/gm;

/** What stands between single backticks in a Markdown text. Not in a block of code: nothing in that is a link. */
const codeIn = (text: string): string[] =>
  [...text.replace(FENCED, "").matchAll(/(?<!`)`([^`\n]+)`(?!`)/g)].map(([, code = ""]) => code);

/**
 * The files that a Markdown text names in a way that a page makes a link of, as they are written there: in links, also as
 * `file:///w/a.ts`, and in backticks if they are called like files, `a.ts` or `Makefile` but not `~/.ssh/id_rsa`. A page
 * is stricter about those, so among them is also what is no file at all.
 */
export const filesIn = (text: string): string[] => [
  ...linksIn(text).flatMap((href) => {
    const address = href.replace(/^file:(?:\/\/(?:localhost)?)?(?=\/(?!\/))/i, "").replace(/^\/(?=[a-z]:\/)/i, "");
    return linkedFile(address) === undefined ? [] : (fileLink(address)?.path ?? []);
  }),
  ...codeIn(text).flatMap((code) => {
    // There a "%" stands for itself.
    const path = fileLink(code.replaceAll("%", "%25"))?.path;
    return path !== undefined && /(?:\.\w+|file)$/i.test(path) ? path : [];
  }),
];
