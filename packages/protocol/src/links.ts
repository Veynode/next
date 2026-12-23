/**
 * The path of the file that a link in Markdown leads to, as it is written there: absolute, or from some folder on. Without
 * the line that agents add to it (`a.ts:12`, `a.ts#L12`). Undefined where it leads elsewhere, such as to the web.
 */
export function linkedFile(href: string): string | undefined {
  if (/^([a-z][a-z\d+.-]*:|\/\/)/i.test(href)) return undefined;
  const path = href.replace(/[?#].*$/, "").replace(/(:\d+){1,2}$/, "");
  try {
    return decodeURIComponent(path) || undefined;
  } catch {
    // A "%" that stands for itself.
    return path;
  }
}

/** Where the links in a Markdown text lead, as they are written. */
export const linksIn = (text: string): string[] =>
  [...text.matchAll(/\]\(\s*(?:<([^<>\n]*)>|((?:[^\s()]|\([^\s()]*\))+))/g)].map(
    ([, quoted, plain]) => quoted ?? plain ?? "",
  );
