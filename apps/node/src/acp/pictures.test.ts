import { expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import {
  type ContentBlock,
  linkedSizesOf,
  namedPictureOf,
  pictureName,
  pictureSize,
  type SessionEvent,
  stepPicture,
  type SessionUpdate,
} from "@veynode/protocol";

import { Log } from "./log";
import { partOf, pictureIn, withoutPictures } from "./pictures";
import { toldState } from "./session-state";

/** Noise, so that it weighs something. */
function png(width: number, height: number): string {
  const chunk = (name: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(Bun.hash.crc32(body), 4);
    return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
  };
  const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0]);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  const lines = Array.from({ length: height }, () => [
    Buffer.from([0]),
    crypto.getRandomValues(Buffer.alloc(width * 3)),
  ]);
  const start = Buffer.from("\x89PNG\r\n\x1a\n", "latin1");
  const pixels = deflateSync(Buffer.concat(lines.flat()));
  return Buffer.concat([start, chunk("IHDR", head), chunk("IDAT", pixels), chunk("IEND", Buffer.alloc(0))]).toString(
    "base64",
  );
}

const picture = (data: string) => ({ type: "image" as const, mimeType: "image/png", data });
const large = picture(png(400, 300));
const small = picture(png(10, 10));
const text: ContentBlock = { type: "text", text: "look" };
const events: SessionEvent[] = [
  { seq: 1, at: 0, type: "prompt", content: [text, large, small] },
  { seq: 2, at: 0, type: "update", update: { sessionUpdate: "agent_message_chunk", content: large } },
];

test("a page gets the large pictures by their names, and each one with its name", async () => {
  const log = new Log("/nowhere/events.jsonl");
  const [prompt, said] = withoutPictures(events, { events: log, session: { cwd: "/nowhere" } });
  if (prompt?.type !== "prompt" || said?.type !== "update") throw new Error("Other entries");
  expect(prompt.content[0]).toBe(text);
  expect(prompt.content[2]).toBe(small);
  const named = namedPictureOf(prompt.content[1]!)!;
  expect(named).toMatchObject({ width: 400, height: 300 });
  expect(said.update).toMatchObject({ content: prompt.content[1]! });
  expect(JSON.stringify(toldState({ queue: [{ id: "b", content: [large] }] })).length).toBeLessThan(500);

  expect(pictureIn(log, [{ id: "b", content: [large] }], named.name)).toBe(large);
  for (const event of events) log.add(event);
  expect(pictureIn(log, [], named.name)).toBe(large);
  const other = picture(png(300, 200));
  log.add({ seq: 3, at: 0, type: "prompt", content: [other] });
  expect(pictureIn(log, [], pictureName(other.data))).toBe(other);
  expect(() => pictureIn(log, [], "another")).toThrow("not in the chat");
});

test("a picture that a tool of Veynode's own gave has its name too, beside what the tool said", () => {
  const log = new Log("/nowhere/events.jsonl");
  const said = { type: "content" as const, content: text };
  const update: SessionUpdate = {
    sessionUpdate: "tool_call_update",
    toolCallId: "a",
    content: [stepPicture(large as never), said],
  };
  const event: SessionEvent = { seq: 1, at: 0, type: "update", update };
  log.add(event);
  const [shown] = withoutPictures([event], { events: log, session: { cwd: "/nowhere" } });
  const [first, second] = (shown as { update: { content: { content: ContentBlock }[] } }).update.content;
  expect(first!.content).toMatchObject({ data: "" });
  expect(second).toBe(said);
  const named = namedPictureOf(first!.content)!;
  expect(named).toMatchObject({ width: 400, height: 300 });
  expect(pictureIn(log, [], named.name)).toBe(large);
});

test("with an answer comes how large the pictures are that it shows from the disk", () => {
  const cwd = mkdtempSync(join(tmpdir(), "veynode-sizes-"));
  try {
    writeFileSync(join(cwd, "my shot (1).png"), Buffer.from(png(40, 30), "base64"));
    const log = new Log(join(cwd, "events.jsonl"));
    let seq = 0;
    const say = (words: string): SessionEvent => {
      const content = { type: "text" as const, text: words };
      const event = { seq: ++seq, at: 0, type: "update", update: { sessionUpdate: "agent_message_chunk", content } };
      log.add(event as SessionEvent);
      return event as SessionEvent;
    };
    const sizes = (...said: SessionEvent[]) =>
      withoutPictures(said, { events: log, session: { cwd } }).map((event) =>
        event.type === "update" && event.update.sessionUpdate === "agent_message_chunk"
          ? linkedSizesOf(event.update.content)
          : undefined,
      );
    const size = { width: 40, height: 30 };
    expect(sizes(say("![a](<my shot (1).png>) ![b](gone.jpg) [c](https://a.b/c.png) ![d](/net/a.b/c.png)"))).toEqual([
      { "my shot (1).png": size, "gone.jpg": { why: "missing" } },
    ]);
    // It comes a few letters at a time, and a page may have the first of them already.
    const pieces = ["\n\n![a]", "(<my sh", "ot (1).p", "ng>) and", " more :)"].map(say);
    expect(sizes(...pieces)).toEqual([undefined, undefined, undefined, { "my shot (1).png": size }, undefined]);
    // Something else may be told between them, and it may come in many.
    const other = (update: object) =>
      log.add({ seq: ++seq, at: 0, type: "update", update: { ...update } } as unknown as SessionEvent);
    other({ sessionUpdate: "tool_call", toolCallId: "t" });
    say("![a](<my sh");
    other({ sessionUpdate: "tool_call_update", toolCallId: "t" });
    const _meta = { claudeCode: { parentToolUseId: "t" } };
    const aside = (text: string) =>
      other({ sessionUpdate: "agent_message_chunk", content: { type: "text", text }, _meta });
    aside("mine](");
    expect(sizes(say("ot (1).png>)"))).toEqual([{ "my shot (1).png": size }]);
    const name = `${"long".repeat(50)}.png`;
    expect(sizes(...[..."\n![a](", ...name, ")"].map(say)).at(-1)).toEqual({ [name]: { why: "missing" } });
    const titled = ["\n\n![a](", "gone.jpg", ' "My', " shot", '")'].map(say);
    expect(sizes(...titled).at(-1)).toEqual({ "gone.jpg": { why: "missing" } });
    // What was said before a text began is not read for it: it may be the whole chat, and the node waits.
    const read = spyOn(log, "at");
    other({ sessionUpdate: "tool_call", toolCallId: "u" });
    const next = say("It is (b).");
    aside(" (c)");
    expect(sizes(next, say(" So (d)."))).toEqual([undefined, undefined]);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("a picture comes in parts, and a copy whole and no larger than asked", async () => {
  const whole = Buffer.from(large.data, "base64");
  const parts: Buffer[] = [];
  for (let from = 0; from < whole.length; from += parts.at(-1)!.length) {
    const { part, bytes } = await partOf(large, { from });
    expect(bytes).toBe(whole.length);
    parts.push(part);
  }
  expect(parts.length).toBeGreaterThan(1);
  expect(Buffer.concat(parts).equals(whole)).toBe(true);

  const copy = await partOf(large, { from: 0, within: { width: 200, height: 200 } });
  expect(copy.part.length).toBe(copy.bytes);
  expect(pictureSize(copy.part.toString("base64"))).toEqual({ width: 200, height: 150 });
  // Nobody can read it, so there is no copy.
  const broken = picture(Buffer.from("not a picture").toString("base64"));
  expect((await partOf(broken, { from: 0, within: { width: 9, height: 9 } })).mimeType).toBe("image/png");
});
