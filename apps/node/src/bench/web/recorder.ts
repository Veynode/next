import { WEB, type WebListen, type WebShow } from "@veynode/protocol";
import { join } from "node:path";

import { isWindows } from "../../programs";
import type { Cast, SendPicture } from "./casts";
import type { BrowserEvent, BrowserLink } from "./cdp";

/** What the extension is to record, in the address of its page: main/window/extension.ts. */
export type Wanted = {
  /** The page, as the DevTools protocol calls it. */
  target: string;
  /** Of the pictures, in px. */
  width: number;
  height: number;
  rate: number;
  /** See `record` of main/window/encoder.ts. */
  generation: number;
};

/** Of the extension, which has it from the key in its manifest (scripts/build-window.ts). */
const ID = "eclimjepfopclhfdjldjbcjflhaaljce";
const folderIn = (program: string) => join(program, "extension");
/** A browser without a window draws no more. */
const MOST_RATE = 60;
/** A video begins a new generation with each size of its pictures: more than this it does not have. */
const GENERATIONS = 1000;

/** What a browser is to be started with, so that it can record its pages. `program`: the folder with what does it. */
export const recorderSwitches = (program: string): string[] => [
  "--enable-unsafe-extension-debugging",
  // Or the page that records, which is in no window, looks only once a second whether the other one is at rest.
  "--disable-background-timer-throttling",
  // Without it only a tab where the person has pressed its button.
  `--allowlisted-extension-id=${ID}`,
  // And no other.
  `--disable-extensions-except=${folderIn(program)}`,
];

/** Rejects when this browser takes no extension. */
export async function loadRecorder(process: BrowserLink, program: string): Promise<void> {
  const load = () => process.send("Extensions.loadUnpacked", { path: folderIn(program) });
  await load();
  if (!isWindows) return;
  // There one that this profile had before stays turned off, without a word. As a new one it is on.
  await process.send("Extensions.uninstall", { id: ID });
  await load();
}

let count = 0;

/**
 * A video of a page in an installed browser, which by itself only has one JPEG after another. A page of an extension
 * makes it. One page may record another only when somebody says which, and a browser that is told to say so by itself
 * does that for every page that asks. The extension needs nobody, and no page can tell that it is there.
 */
export class RecordedCast implements Cast {
  readonly #process: BrowserLink;
  readonly #url: string;
  readonly #open: (url: string) => Promise<string>;
  readonly #send: SendPicture;
  readonly #onEnd: () => void;
  readonly #first = Promise.withResolvers<void>();
  /** The page that records, once it is there. */
  #opened: Promise<string> | undefined;
  #targetId: string | undefined;
  #sessionId: string | undefined;
  /** It can be told how it is heard. */
  #isReady = false;
  #hasBegun = false;
  #isOver = false;
  #form: WebListen["form"];

  /**
   * `target`: the page. `open`: opens one that is in no window, and has its id. `onEnd`: no other picture comes, though
   * it began well.
   */
  constructor(
    process: BrowserLink,
    target: string,
    { width, height, scale, rate }: WebShow,
    { open, send, onEnd }: { open: (url: string) => Promise<string>; send: SendPicture; onEnd: () => void },
  ) {
    const wanted: Wanted = {
      ...{ target, width: Math.round(width * scale), height: Math.round(height * scale) },
      ...{ rate: Math.min(MOST_RATE, rate), generation: ++count * GENERATIONS },
    };
    this.#url = `chrome-extension://${ID}/page.html#${encodeURIComponent(JSON.stringify(wanted))}`;
    this.#process = process;
    this.#open = open;
    this.#send = send;
    this.#onEnd = onEnd;
  }

  async begin(): Promise<void> {
    // It may fail before anybody waits for it.
    this.#first.promise.catch(() => {});
    this.#opened = this.#open(this.#url);
    const targetId = (this.#targetId = await this.#opened);
    const attached = await this.#process.send("Target.attachToTarget", { targetId, flatten: true });
    this.#sessionId = attached.sessionId as string;
    // Only with the first does the page get the others, and it begins with the last.
    await Promise.all([
      this.#ask("Runtime.enable"),
      this.#ask("Runtime.addBinding", { name: "tellSound" }),
      this.#ask("Runtime.addBinding", { name: "tell" }),
    ]);
    await this.#first.promise;
  }

  hear({ method, params, sessionId }: BrowserEvent): boolean {
    if (this.#sessionId !== undefined && sessionId === this.#sessionId) {
      if (method === "Runtime.bindingCalled")
        if (params.name === "tell") this.#hearFrame(params.payload as string);
        else this.#hearSound(params.payload as string);
      return true;
    }
    if (sessionId !== undefined || params.targetId !== this.#targetId || !/Destroyed|Crashed/.test(method))
      return false;
    this.#over();
    return true;
  }

  drawn(number: number): void {
    this.#run(`drawnUpTo(${Number(number)})`);
  }

  listen(form: WebListen["form"]): void {
    this.#form = form;
    // Who watches may write there what they like.
    if (this.#isReady) this.#run(`listen(${form === "opus" || form === "pcm" ? JSON.stringify(form) : ""})`);
  }

  async end(): Promise<void> {
    this.#isOver = true;
    const targetId = await this.#opened?.catch(() => undefined);
    if (targetId !== undefined) await this.#process.send("Target.closeTarget", { targetId }).catch(() => {});
  }

  #ask(method: string, params?: object) {
    return this.#process.send(method, { ...params }, this.#sessionId);
  }

  #run(expression: string): void {
    void this.#ask("Runtime.evaluate", { expression }).catch(() => {});
  }

  /** `frame`: in base64, or nothing when there will be no other. */
  #hearFrame(frame: string): void {
    if (frame === "") return this.#over();
    this.#hasBegun = true;
    this.#first.resolve();
    this.#send(WEB.frame, Buffer.from(frame, "base64"));
  }
  /** The same of the sound, but nothing at first. */
  #hearSound(packet: string): void {
    if (packet !== "") return this.#send(WEB.sound, Buffer.from(packet, "base64"));
    this.#isReady = true;
    this.listen(this.#form);
  }

  #over(): void {
    if (this.#isOver) return;
    this.#isOver = true;
    if (this.#hasBegun) this.#onEnd();
    else this.#first.reject(new Error("The page cannot be recorded"));
  }
}
