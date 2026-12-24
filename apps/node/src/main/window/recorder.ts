import type { WebShow } from "@veynode/protocol";
import { ipcRenderer } from "electron";

import { drawnUpTo, record } from "./encoder";

/** Records the page that the program has chosen. Called by unseen.ts, once. */
async function begin({ rate, ...show }: WebShow, generation: number): Promise<void> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    // Without a size it makes each picture as large as the screen of this computer.
    video: {
      width: { max: Math.round(show.width * show.scale) },
      height: { max: Math.round(show.height * show.scale) },
      frameRate: { ideal: rate, max: rate },
    },
    audio: false,
  });
  const send = (frame: Uint8Array) => ipcRenderer.send("frame", frame);
  await record({ stream, rate, generation, send, ended: () => send(new Uint8Array()) });
}

ipcRenderer.on("drawn", (_event, number: number) => drawnUpTo(number));
// What goes wrong before the first picture is the answer.
Object.assign(globalThis, { begin });
