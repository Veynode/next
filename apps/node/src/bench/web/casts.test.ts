import { WEB, type WebListen } from "@veynode/protocol";
import { afterEach, expect, setSystemTime, test } from "bun:test";

import { type Cast, PictureCast, type SendPicture, VideoCast } from "./casts";
import type { BrowserProcess } from "./cdp";

const { picture, frame, sound } = WEB;
const nothing = new Uint8Array();
/** Lets everything go on that waits for nothing. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

/** A page whose pictures and videos come when the test says so. */
function filmed() {
  const sent: number[] = [];
  let sendPicture: SendPicture = () => {};
  let hasPictures = false;
  const videos: {
    send: SendPicture;
    onEnd: () => void;
    begun: ReturnType<typeof Promise.withResolvers<void>>;
    isOver: boolean;
    form?: WebListen["form"];
  }[] = [];
  const idle = { hear: () => false, drawn: () => {}, listen: () => {} };
  const cast = new VideoCast(
    (kind) => void sent.push(kind),
    (send): Cast => {
      sendPicture = send;
      return { ...idle, begin: async () => void (hasPictures = true), end: async () => void (hasPictures = false) };
    },
    (send, onEnd): Cast => {
      const video: (typeof videos)[number] = { send, onEnd, begun: Promise.withResolvers<void>(), isOver: false };
      videos.push(video);
      return {
        ...{ ...idle, begin: () => video.begun.promise, end: async () => void (video.isOver = true) },
        listen: (form) => void (video.form = form),
      };
    },
  );
  return { cast, sent, videos, sendPicture: () => hasPictures && sendPicture(picture, nothing) };
}

afterEach(() => void setSystemTime());

test("pictures come until the video does, and none after it", async () => {
  const { cast, sent, videos, sendPicture } = filmed();
  await cast.begin();
  sendPicture();
  videos[0]!.send(frame, nothing);
  sendPicture();
  videos[0]!.begun.resolve();
  await settled();
  sendPicture();
  expect(sent).toEqual([picture, frame]);
});

test("a page that stands still is heard before its first frame, and the pictures go on until that", async () => {
  const { cast, sent, videos, sendPicture } = filmed();
  await cast.begin();
  videos[0]!.send(sound, nothing);
  sendPicture();
  videos[0]!.send(frame, nothing);
  sendPicture();
  expect(sent).toEqual([sound, picture, frame]);
});

test("who listened to a video that broke off hears the next one too", async () => {
  const { cast, videos } = filmed();
  cast.listen("opus");
  await cast.begin();
  videos[0]!.send(frame, nothing);
  videos[0]!.begun.resolve();
  await settled();
  cast.listen("pcm");
  setSystemTime(Date.now() + 60_000);
  videos[0]!.onEnd();
  await settled();
  expect(videos.map(({ form }) => form)).toEqual(["pcm", "pcm"]);
});

test("where no video comes the pictures go on", async () => {
  const { cast, sent, videos, sendPicture } = filmed();
  await cast.begin();
  videos[0]!.begun.reject(new Error("It cannot"));
  await settled();
  sendPicture();
  expect({ sent, isOver: videos[0]!.isOver }).toEqual({ sent: [picture], isOver: true });
});

test("a video that breaks off is begun again, unless it did so at once", async () => {
  const { cast, sent, videos, sendPicture } = filmed();
  const breakOff = async (after: number) => {
    const video = videos.at(-1)!;
    video.send(frame, nothing);
    video.begun.resolve();
    await settled();
    setSystemTime(Date.now() + after);
    video.onEnd();
    await settled();
    sendPicture();
  };
  setSystemTime(0);
  await cast.begin();
  await breakOff(60_000);
  expect(videos).toHaveLength(2);
  await breakOff(1_000);
  expect(videos).toHaveLength(2);
  expect(sent).toEqual([frame, picture, frame, picture]);
});

test("a video that breaks off with its first frame leaves the pictures there", async () => {
  const { cast, sent, videos, sendPicture } = filmed();
  await cast.begin();
  videos[0]!.send(frame, nothing);
  videos[0]!.begun.resolve();
  videos[0]!.onEnd();
  await settled();
  sendPicture();
  expect(sent).toEqual([frame, picture]);
});

test("one that is hidden before its video came has none", async () => {
  const { cast, sent, videos } = filmed();
  await cast.begin();
  await cast.end();
  videos[0]!.send(frame, nothing);
  videos[0]!.begun.reject(new Error("It is closed"));
  await settled();
  expect({ sent, isOver: videos[0]!.isOver }).toEqual({ sent: [], isOver: true });
});

/** As much of a JPEG as says how large it is. */
const jpegOf = (width: number, height: number) => {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 0, 0, 0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  head.writeUInt16BE(height, 7);
  head.writeUInt16BE(width, 9);
  return head.toString("base64");
};

/** The pictures of a page of 390 x 700 px that is to be twice as sharp. */
function pictured() {
  const process = { send: async () => ({}) } as unknown as BrowserProcess;
  const numbers: number[] = [];
  const show = { width: 390, height: 700, scale: 2, mobile: true, form: "pictures", rate: 60 } as const;
  const cast = new PictureCast(process, "page", show, (_kind, bytes) =>
    numbers.push(Buffer.from(bytes).readUInt32BE()),
  );
  const hear = (width: number, height: number) =>
    cast.hear({ method: "Page.screencastFrame", params: { data: jpegOf(width, height) }, sessionId: "page" });
  return { cast, hear, numbers };
}

test("a page that stands still is seen where the browser draws it less sharp", async () => {
  const { cast, hear, numbers } = pictured();
  await cast.begin();
  hear(390, 700);
  expect(numbers).toHaveLength(1);
});

test("the picture from before a page was turned is left out, and the numbers go on after a break", async () => {
  const { cast, hear, numbers } = pictured();
  await cast.begin();
  hear(700, 390);
  expect(numbers).toHaveLength(0);
  hear(780, 1400);
  await cast.end();
  await cast.begin();
  hear(780, 1400);
  expect(numbers).toHaveLength(2);
  expect(numbers[1]).toBeGreaterThan(numbers[0]!);
});
