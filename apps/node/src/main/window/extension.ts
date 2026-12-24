import type { Wanted } from "../../bench/web/recorder";
import { drawnUpTo, record } from "./encoder";

/** What Chrome has for extensions, as far as this needs it. */
declare const chrome: {
  debugger: { getTargets: () => Promise<{ id: string; tabId?: number }[]> };
  tabCapture: { getMediaStreamId: (of: { targetTabId: number | undefined }) => Promise<string> };
};
declare global {
  /** The node puts it here: it gets each frame in base64, and nothing when there will be no other. */
  var tell: ((frame: string) => void) | undefined;
}

/**
 * Runs in the browsers of the person, in a page of an extension that the node has loaded there (bench/web/recorder.ts),
 * and records the tab that the address of this page names.
 */
async function begin(): Promise<void> {
  // This page may be here a moment before it.
  while (!globalThis.tell) await new Promise((resolve) => setTimeout(resolve, 1));
  const { tell } = globalThis;
  try {
    const { target, width, height, rate, generation } = JSON.parse(
      decodeURIComponent(location.hash.slice(1)),
    ) as Wanted;
    const tab = (await chrome.debugger.getTargets()).find(({ id }) => id === target);
    const id = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab?.tabId });
    const video = {
      mandatory: {
        ...{ chromeMediaSource: "tab", chromeMediaSourceId: id },
        ...{ maxWidth: width, maxHeight: height, maxFrameRate: rate },
      },
    };
    // Its own words for that, which are in no standard.
    const stream = await navigator.mediaDevices.getUserMedia({ video: video as MediaTrackConstraints });
    const send = (frame: Uint8Array) => tell(frame.toBase64());
    await record({ stream, rate, generation, send, ended: () => tell("") });
  } catch {
    tell("");
  }
}

Object.assign(globalThis, { drawnUpTo });
void begin();
