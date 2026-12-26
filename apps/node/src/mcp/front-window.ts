import type { ScreenBox, WindowSaid } from "@veynode/protocol";
import { beginning } from "@veynode/protocol/printed";

import { frontWindow, pictureOfWindow, readWindow } from "../bench/windows";
import { treeOf } from "./computer-tools";

/** What scripts/build-mac-apps.ts and scripts/build-window-keys.ts say of the app in front. */
type Front = {
  pid: number;
  app: string;
  /** What one sees of its window, where that is less than what agent-desktop says: Windows counts a clear frame too. */
  at?: ScreenBox;
  /** Its desktop draws no window that others show through: what flies over it would make all of it black. */
  isFlat?: boolean;
};

/** So much of what is written in a window goes along. */
const MOST_TEXT = 20_000;

type Options = {
  /** It hears the keys. Undefined: nothing does. */
  program: string | undefined;
  /** How agent-desktop is started. */
  hands: string[] | undefined;
  /** The process of Veynode's own window: that one is not sent to itself. */
  windowPid: () => number | undefined;
  /** To the web app in that window, which comes to the front with a picture. */
  say: (said: WindowSaid) => Promise<void>;
};

/**
 * Both Command keys, or both Ctrl keys where there is no Command, send the window in front to a chat, as a picture and as the text that is in it. The person does it,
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
    const watcher = Bun.spawn([program, "watch"], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "ignore",
      windowsHide: true,
    });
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

  /** Windows does not let the window do that itself while the person is in another app: it would only blink below. */
  #bringToFront(): void {
    const pid = this.#options.windowPid();
    if (process.platform !== "win32" || !this.#watcher || pid === undefined) return;
    void this.#watcher.stdin.write(`${pid}\n`);
    void this.#watcher.stdin.flush();
  }

  /** One after the other: who presses twice wants one. */
  async take({ pid, app, at, isFlat }: Front): Promise<void> {
    const { hands, windowPid, say } = this.#options;
    if (this.#isBusy || !hands || pid === windowPid()) return;
    this.#isBusy = true;
    try {
      const shot = `${Date.now()}-${++this.#count}`;
      let text: Promise<string | undefined>;
      try {
        const window = await frontWindow(hands, pid);
        if (!window) throw new Error(`${app} shows no window`);
        const { id, bounds = at } = window;
        // At the same time: a picture of a window has nothing in it that is drawn over that.
        const begun = bounds && !isFlat && say({ command: "shot-begins", shot, at: at ?? bounds });
        text = readWindow(hands, id).then(
          (read) => beginning(treeOf(read, false), MOST_TEXT),
          // Such as without the permission for it: the picture is enough.
          () => undefined,
        );
        const [picture] = await Promise.all([pictureOfWindow(hands, id), begun]);
        await say({ command: "shot", shot, app, picture });
        this.#bringToFront();
      } catch (error) {
        const problem = error instanceof Error ? error.message : String(error);
        await say({ command: "shot", shot, app, problem });
        return this.#bringToFront();
      }
      await say({ command: "shot-text", shot, text: await text });
    } finally {
      this.#isBusy = false;
    }
  }
}
