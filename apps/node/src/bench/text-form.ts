import { access, constants } from "node:fs/promises";

/** A longer one is only shown: a phone could not keep up with who types in it. */
const MOST_EDITED = 512 * 1024;
export const BOM = "\uFEFF";

/** How the lines of a text end. Undefined: not all of them alike, or as nobody ends them any more. */
function endingOf(text: string): "\n" | "\r\n" | undefined {
  const count = (what: string) => text.split(what).length - 1;
  const returns = count("\r");
  if (returns === 0) return "\n";
  return count("\r\n") === returns && count("\n") === returns ? "\r\n" : undefined;
}

/**
 * How a text is written on the disk, or undefined for one that would come back from a page as another one: in the field
 * there every line ends alike, and what is no UTF-8 is lost.
 */
export function writtenAs(bytes: Uint8Array): { ending: "\n" | "\r\n"; bom: boolean } | undefined {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
  const ending = endingOf(text);
  return ending && { ending, bom: text.startsWith(BOM) };
}

/** Whether a page may offer to change a text with these bytes, all there are of it. Where it is, is not asked here. */
export async function canEdit(path: string, bytes: Uint8Array): Promise<boolean> {
  return bytes.length <= MOST_EDITED && writtenAs(bytes) !== undefined && (await isWritable(path));
}

export const isWritable = (path: string): Promise<boolean> =>
  access(path, constants.W_OK).then(
    () => true,
    () => false,
  );
