import type { Notice } from "@veynode/protocol";
import { Notification } from "electron";

/** The system may say nothing. */
const ANSWER_MS = 10_000;

/** Those that are there, by their chat. One that nobody holds any more hears no press. */
const shown = new Map<string, Notification>();

/**
 * Shows it in the place of the one before of that chat. Throws when the system does not let it. `onOpen`: it was pressed.
 * Not on a Mac, where the node has a program of its own for that: scripts/build-notices.ts.
 */
export function notify(notice: Notice, onOpen: (notice: Notice) => void): Promise<void> {
  const { title, body, sessionId, task } = notice;
  const about = task ?? sessionId;
  shown.get(about)?.close();
  const one = new Notification({ title, body });
  shown.set(about, one);
  const forget = () => void (shown.get(about) === one && shown.delete(about));
  return new Promise((resolve, reject) => {
    const late = setTimeout(resolve, ANSWER_MS);
    one.on("show", () => {
      clearTimeout(late);
      resolve();
    });
    one.on("failed", (_event, error) => {
      clearTimeout(late);
      forget();
      reject(new Error(error));
    });
    one.on("click", () => {
      forget();
      onOpen(notice);
    });
    one.on("close", forget);
    one.show();
  });
}
