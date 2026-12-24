/** `at` and `end` in ms from its beginning. `config`: how its H.264 is to be read (`avcC`). */
export type Video = {
  width: number;
  height: number;
  config: Uint8Array;
  frames: { at: number; size: number; isKey: boolean }[];
  /** All frames, one behind the other. */
  data: Uint8Array;
  end: number;
};

/** The parts of a second in the file. */
const TIMES = 90_000;

type Part = Uint8Array | number[];

const u16 = (...values: number[]) => values.flatMap((value) => [(value >> 8) & 255, value & 255]);
const u32 = (...values: number[]) => values.flatMap((value) => [...u16(value >>> 16), ...u16(value & 0xffff)]);
const letters = (text: string) => [...text].map((letter) => letter.charCodeAt(0));
const none = (count: number) => Array<number>(count).fill(0);

function box(type: string, ...parts: Part[]): Uint8Array {
  const size = 8 + parts.reduce((sum, { length }) => sum + length, 0);
  const bytes = new Uint8Array(size);
  bytes.set([...u32(size), ...letters(type)]);
  let at = 8;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

/** It is neither moved nor turned. */
const AS_IT_IS = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** A video file without sound, as every browser and phone plays it. What it needs to begin stands before the frames. */
export function mp4Of({ width, height, config, frames, data, end }: Video): Uint8Array {
  const times = [...frames.map(({ at }) => at), end].map((ms) => Math.round((ms * TIMES) / 1000));
  const long = times.at(-1)!;
  const lasts = frames.map((_, index) => times[index + 1]! - times[index]!);
  const keys = frames.flatMap(({ isKey }, index) => (isKey ? [index + 1] : []));

  const head = box("ftyp", letters("isom"), u32(512), letters("isomiso2avc1mp41"));
  const looks = box(
    "avc1",
    ...[none(6), u16(1), none(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), none(32), u16(24, 0xffff)],
    box("avcC", config),
  );
  /** `from`: where in the file the frames begin. */
  const about = (from: number) =>
    box(
      "moov",
      box("mvhd", u32(0, 0, 0, TIMES, long, 0x10000), u16(0x100), none(10), AS_IT_IS, none(24), u32(2)),
      box(
        "trak",
        box("tkhd", u32(3, 0, 0, 1, 0, long), none(16), AS_IT_IS, u32(width * 65_536, height * 65_536)),
        box(
          "mdia",
          box("mdhd", u32(0, 0, 0, TIMES, long), u16(0x55c4, 0)),
          box("hdlr", u32(0, 0), letters("vide"), none(12), letters("Video\0")),
          box(
            "minf",
            box("vmhd", u32(1), none(8)),
            box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
            box(
              "stbl",
              box("stsd", u32(0, 1), looks),
              box("stts", u32(0, lasts.length, ...lasts.flatMap((last) => [1, last]))),
              box("stss", u32(0, keys.length, ...keys)),
              // All in one piece.
              box("stsc", u32(0, 1, 1, frames.length, 1)),
              box("stsz", u32(0, 0, frames.length, ...frames.map(({ size }) => size))),
              box("stco", u32(0, 1, from)),
            ),
          ),
        ),
      ),
    );
  const from = head.length + about(0).length + 8;
  return Buffer.concat([head, about(from), box("mdat", data)]);
}
