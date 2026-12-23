import type { GitBlock } from "../git";

/**
 * A file with only some of its changes: what it was, where these lines of what it is now have taken the place of
 * theirs. It goes by bytes, so that what is no UTF-8 stays as it is.
 */
export function withBlocks(before: Buffer, after: Buffer, blocks: GitBlock[]): Buffer {
  const [old, now] = [startsOf(before), startsOf(after)];
  const linesOf = (text: Buffer, starts: number[], from: number, to: number) => {
    if (from > to || to >= starts.length) throw new Error("These changes are not in the file");
    return text.subarray(starts[from], starts[to]);
  };
  let at = 0;
  const pieces = blocks.flatMap((block) => {
    const kept = linesOf(before, old, at, block.old[0]);
    if (block.old[0] > block.old[1]) throw new Error("These changes are not in the file");
    at = block.old[1];
    return [kept, linesOf(after, now, ...block.new)];
  });
  const all = [...pieces, linesOf(before, old, at, old.length - 1)].filter(({ length }) => length > 0);
  // The last line of a file may have no end, and be followed by others now.
  const end = Buffer.from(before.includes("\r\n") ? "\r\n" : "\n");
  return Buffer.concat(all.flatMap((piece, i) => (i < all.length - 1 && piece.at(-1) !== 10 ? [piece, end] : [piece])));
}

/** Where each line starts, and then where the text ends. */
export function startsOf(text: Buffer): number[] {
  const starts = [0];
  for (let at = text.indexOf(10); at !== -1; at = text.indexOf(10, at + 1)) starts.push(at + 1);
  if (starts.at(-1) !== text.length) starts.push(text.length);
  return starts;
}
