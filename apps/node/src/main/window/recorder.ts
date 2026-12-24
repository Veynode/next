import type { WebListen, WebShow } from "@veynode/protocol";
import { ipcRenderer } from "electron";

import { drawnUpTo, record } from "./encoder";
import { listen, recordSound } from "./sound";

/**
 * Records the page that the program has chosen. Called by unseen.ts, once. `sound`: how it is heard. A program that runs
 * since before an update gives none, and knows nothing of it.
 */
async function begin({ rate, ...show }: WebShow, generation: number, sound?: WebListen): Promise<void> {
  listen(sound?.form);
  const stream = await navigator.mediaDevices.getDisplayMedia({
    // Without a size it makes each picture as large as the screen of this computer.
    video: {
      width: { max: Math.round(show.width * show.scale) },
      height: { max: Math.round(show.height * show.scale) },
      frameRate: { ideal: rate, max: rate },
    },
    // As it is, and not as somebody's speech is best.
    audio: sound !== undefined && { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const send = (frame: Uint8Array) => ipcRenderer.send("frame", frame);
  void recordSound(stream, (packet) => ipcRenderer.send("sound", packet)).catch(console.error);
  await record({ stream, rate, generation, send, ended: () => send(new Uint8Array()) });
}

ipcRenderer.on("drawn", (_event, number: number) => drawnUpTo(number));
ipcRenderer.on("listen", (_event, form: WebListen["form"]) => listen(form));
// What goes wrong before the first picture is the answer.
Object.assign(globalThis, { begin });
