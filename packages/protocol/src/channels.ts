/**
 * Binary messages, for what is too much or too often for JSON. The page picks a number when it opens a channel, and
 * each message starts with it: `[u32 channel][payload]`. A page's payload to a terminal is what was typed, as it is.
 */
export function packFrame(channel: number, payload: Uint8Array): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(4 + payload.length);
  new DataView(frame.buffer).setUint32(0, channel);
  frame.set(payload, 4);
  return frame;
}

export function readFrame(frame: Uint8Array): { channel: number; payload: Uint8Array } {
  return { channel: viewOf(frame).getUint32(0), payload: frame.subarray(4) };
}

/** Some of what a terminal printed. */
export type TerminalOutput = {
  /** How far it has printed after these bytes: what `terminal/open` goes on from. No two shells share a position. */
  position: number;
  /** How large the terminal is. Without bytes it only says this. */
  cols: number;
  rows: number;
  /**
   * Programs ask a terminal things: its colors, where the cursor is. Of all pages that show it one answers, and only
   * to what is printed now, not to what is shown again. Without bytes: whether this page is the one.
   */
  answers: boolean;
  bytes: Uint8Array;
};

/** `[f64 position][u16 cols][u16 rows][u8 answers][bytes]` */
const OUTPUT_HEAD = 13;

export function packOutput({ position, cols, rows, answers, bytes }: TerminalOutput): Uint8Array<ArrayBuffer> {
  const payload = new Uint8Array(OUTPUT_HEAD + bytes.length);
  const view = new DataView(payload.buffer);
  view.setFloat64(0, position);
  view.setUint16(8, cols);
  view.setUint16(10, rows);
  view.setUint8(12, answers ? 1 : 0);
  payload.set(bytes, OUTPUT_HEAD);
  return payload;
}

export function readOutput(payload: Uint8Array): TerminalOutput {
  const view = viewOf(payload);
  return {
    position: view.getFloat64(0),
    cols: view.getUint16(8),
    rows: view.getUint16(10),
    answers: view.getUint8(12) === 1,
    bytes: payload.subarray(OUTPUT_HEAD),
  };
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** So many characters are copied from one computer to another. The engine takes 256 KiB. */
export const LONGEST_COPY = 80_000;
