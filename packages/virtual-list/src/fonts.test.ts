import { expect, test } from "bun:test";

import { onFonts } from "./fonts";

test("only a font that was not there is news, however often one is said to load", async () => {
  const face = (family: string, status: string) => ({ family, status });
  const faces = [face("a", "loaded"), face("b", "unloaded")];
  const fonts = Object.assign(new EventTarget(), {
    status: "loaded",
    ready: Promise.resolve(),
    [Symbol.iterator]: () => faces[Symbol.iterator](),
  });
  const say = async () => {
    fonts.dispatchEvent(new Event("loading"));
    await new Promise((done) => setTimeout(done));
  };
  const before = globalThis.document;
  globalThis.document = { fonts } as unknown as Document;
  try {
    let times = 0;
    const stop = onFonts(() => times++);
    await say();
    expect(times).toBe(0);
    faces[1]!.status = "loaded";
    await say();
    await say();
    expect(times).toBe(1);
    stop();
  } finally {
    globalThis.document = before;
  }
});
