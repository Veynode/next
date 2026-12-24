import type { Wanted } from "../../bench/web/recorder";
import { drawnUpTo, record } from "./encoder";
import { keepSilent } from "./silence";
import { listen, recordSound } from "./sound";

/** What Chrome has for extensions, as far as this needs it. */
declare const chrome: {
  debugger: { getTargets: () => Promise<{ id: string; tabId?: number }[]> };
  tabCapture: { getMediaStreamId: (of: { targetTabId: number | undefined }) => Promise<string> };
};
declare global {
  /** The node puts it here. It gets each frame, in base64, and nothing when that was the last one. */
  var tell: ((frame: string) => void) | undefined;
  /**
   * The same for the sound. It gets nothing first: from then on `listen` is here. A node that runs since before an update
   * does not have it, and knows nothing of the sound.
   */
  var tellSound: ((packet: string) => void) | undefined;
}

/**
 * Runs in the browsers of the person, in a page of an extension that the node has loaded there (bench/web/recorder.ts),
 * and records the tab that the address of this page names.
 */
async function begin(): Promise<void> {
  // This page may be here a moment before it.
  while (!globalThis.tell) await new Promise((resolve) => setTimeout(resolve, 1));
  const { tell, tellSound } = globalThis;
  tellSound?.("");
  try {
    const { target, width, height, rate, generation } = JSON.parse(
      decodeURIComponent(location.hash.slice(1)),
    ) as Wanted;
    const tab = (await chrome.debugger.getTargets()).find(({ id }) => id === target);
    const id = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab?.tabId });
    const source = { chromeMediaSource: "tab", chromeMediaSourceId: id };
    const size = { maxWidth: width, maxHeight: height, maxFrameRate: rate };
    // Its own words for that, which are in no standard. Only one may record a tab: so both come from here.
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { mandatory: { ...source, ...size } } as MediaTrackConstraints,
      audio: tellSound !== undefined && ({ mandatory: source } as MediaTrackConstraints),
    });
    const send = (frame: Uint8Array) => tell(frame.toBase64());
    void recordSound(stream, (packet) => tellSound?.(packet.toBase64())).catch(console.error);
    await record({ stream, rate, generation, send, ended: () => tell("") });
  } catch {
    tell("");
  }
}

// The background of the extension has no page.
if (!("document" in globalThis)) keepSilent();
else {
  Object.assign(globalThis, { drawnUpTo, listen });
  void begin();
}
