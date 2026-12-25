import type { WindowSaid } from "@veynode/protocol";
import { beginning } from "@veynode/protocol/printed";

import { frontWindow, pictureOfWindow, readWindow } from "../bench/windows";
import { treeOf } from "./computer-tools";

/** What scripts/build-mac-apps.ts says of the app in front. */
type Front = { pid: number; app: string };

/** So much of what is written in a window goes along. */
const MOST_TEXT = 20_000;

type Options = {
  /** It hears the keys, on a Mac. Undefined: nothing does. */
  program: string | undefined;
  /** How agent-desktop is started. */
  hands: string[] | undefined;
  /** The process of Veynode's own window: that one is not sent to itself. */
  windowPid: () => number | undefined;
  /** To the web app in that window, which comes to the front with a picture. */
  say: (said: WindowSaid) => Promise<void>;
};

/**
 * Both Command keys send the window in front to a chat, as a picture and as the text that is in it. The person does it,
 * so nobody is asked. The picture comes first: a large window takes seconds to read.
 */
export class FrontWindow {
  readonly #options: Options;
  #watcher: Bun.Subprocess<"pipe", "pipe", "ignore"> | undefined;
  #isBusy = false;
  #count = 0;

  constructor(options: Options) {
    this.#options = options;
  }

  watch(on: boolean): void {
    const { program, hands } = this.#options;
    if (on === (this.#watcher !== undefined) || program === undefined || !hands) return;
    if (!on) {
      this.#watcher?.kill();
      this.#watcher = undefined;
      return;
    }
    // It ends with its input, and so also with a node that was killed.
    const watcher = Bun.spawn([program, "watch"], { stdin: "pipe", stdout: "pipe", stderr: "ignore" });
    this.#watcher = watcher;
    void this.#hear(watcher)
      .catch(console.error)
      .finally(() => {
        if (this.#watcher === watcher) this.#watcher = undefined;
      });
  }

  async #hear({ stdout }: { stdout: ReadableStream<Uint8Array<ArrayBuffer>> }): Promise<void> {
    let rest = "";
    const decoder = new TextDecoder();
    for await (const bytes of stdout) {
      const lines = (rest + decoder.decode(bytes, { stream: true })).split("\n");
      rest = lines.pop()!;
      for (const line of lines) void this.take(JSON.parse(line) as Front).catch(console.error);
    }
  }

  /** One after the other: who presses twice wants one. */
  async take({ pid, app }: Front): Promise<void> {
    const { hands, windowPid, say } = this.#options;
    if (this.#isBusy || !hands || pid === windowPid()) return;
    this.#isBusy = true;
    try {
      const shot = `${Date.now()}-${++this.#count}`;
      let text: Promise<string | undefined>;
      try {
        const window = await frontWindow(hands, pid);
        if (!window) throw new Error(`${app} shows no window`);
        const { id, bounds } = window;
        if (bounds) await say({ command: "shot-begins", shot, at: bounds });
        text = readWindow(hands, id).then(
          (read) => beginning(treeOf(read, false), MOST_TEXT),
          // Such as without the permission for it: the picture is enough.
          () => undefined,
        );
        await say({ command: "shot", shot, app, picture: await pictureOfWindow(hands, id) });
      } catch (error) {
        const problem = error instanceof Error ? error.message : String(error);
        return await say({ command: "shot", shot, app, problem });
      }
      await say({ command: "shot-text", shot, text: await text });
    } finally {
      this.#isBusy = false;
    }
  }
}
