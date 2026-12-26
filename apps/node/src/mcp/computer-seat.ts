import { chmodSync, existsSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { answerOf } from "../programs";
import { tidyAway } from "../store/held";
import { POINTER_TIP, pointerPicture } from "./pointer-picture";
import { McpServer } from "./server";

/** How the person sees on the screen who clicks there. `color`: as #rrggbb. `id`, `icon`: of the agent, for its mark. */
export type Pointer = { name: string; color?: string | undefined; id?: string | undefined; icon?: string | undefined };
export type Seen = { app?: string | undefined; window_id?: string | undefined };
type Program = { program: string; holder: string | undefined };
/** What an agent-desktop command says. */
export type Envelope = { ok: boolean; data?: unknown; error?: { code?: string } };

/** The programs end when nobody has used them this long. */
const IDLE_MS = 60_000;
/** The pointer is only there to be seen: nothing waits longer for it. */
const POINTER_MS = 3000;
export const POINTER_COLOR = "#328cff";

/**
 * `hand` moves the real mouse. It is a program of its own, for one never becomes the other. `session`: what both know
 * together, the refs and the pointer.
 */
type Programs = { background: McpServer; hand: McpServer; session: string | undefined };

/**
 * What one agent uses the apps by: agent-desktop, with refs and a pointer of its own. Of several that work at once
 * agent-desktop does one thing after the other.
 */
export class Seat {
  readonly #called: string;
  readonly #program: Program;
  readonly #onIdle: () => void;
  #programs: Promise<Programs> | undefined;
  #idle: Timer | undefined;
  /** How many calls the programs work at. */
  #running = 0;
  #isPointerOn = false;
  /** Where the picture of the pointer is, as long as the programs run. */
  #pictures: string | undefined;
  /** Ends when what was last asked of the pointer is done. */
  #pointing = Promise.resolve();

  /** `called`: what agent-desktop keeps for it has this name. `onIdle`: nobody has used it for a while. */
  constructor(called: string, program: Program, onIdle: () => void) {
    this.#called = called;
    this.#program = program;
    this.#onIdle = onIdle;
  }

  /** While something is done with it the programs do not end. */
  async during<T>(how: () => Promise<T>): Promise<T> {
    // They may be about to end, for nothing was done for a while.
    clearTimeout(this.#idle);
    this.#running++;
    try {
      return await how();
    } finally {
      this.#running--;
      this.#restLater();
    }
  }

  /** What agent-desktop answers, as it says it. `real`: with the person's own mouse. */
  async call(command: string, args: Record<string, unknown>, signal?: AbortSignal, real = false): Promise<string> {
    const { background, hand } = await this.#start();
    const { content } = await (real ? hand : background).call(`desktop_${command}`, args, signal ? { signal } : {});
    return content[0]?.type === "text" ? content[0].text : "";
  }

  get isPointerOn(): boolean {
    return this.#isPointerOn;
  }

  showPointer({ name, color = POINTER_COLOR, id, icon }: Pointer): Promise<void> {
    if (this.#isPointerOn) return this.#pointing;
    this.#isPointerOn = true;
    let image: string | undefined;
    try {
      this.#pictures ??= mkdtempSync(join(tmpdir(), "veynode-pointer-"));
      // Another picture has another name, or the one before would stay.
      image = join(this.#pictures, `${Bun.hash([color, id, icon].join()).toString(36)}.png`);
      if (!existsSync(image)) writeFileSync(image, pointerPicture(color, id, icon));
    } catch {
      // Then it has the arrow of agent-desktop, and its name.
      image = undefined;
    }
    // The most words it takes: by itself it would cut a name after six.
    const look = image === undefined ? { label: name, max_words: 12, rim: "#ffffff" } : { image, hotspot: POINTER_TIP };
    return this.#draw("cursor_overlay_enable", { accent: color, no_highlight: true, ...look });
  }

  hidePointer(): void {
    if (!this.#isPointerOn) return;
    this.#isPointerOn = false;
    void this.#draw("cursor_overlay_disable", {});
  }

  /**
   * agent-desktop moves the pointer only to what it does something with. To bring into view what is there already does
   * nothing but that, so it is something of the window's frame, which nothing scrolls.
   */
  pointAt(pointer: Pointer, window: Seen): void {
    void this.showPointer(pointer);
    void this.#next(async (signal) => {
      if (!this.#isPointerOn) return;
      const text = await this.call("snapshot", { ...window, compact: true, max_depth: FRAME_DEPTH }, signal);
      const { tree } = ((JSON.parse(text) as Envelope).data ?? {}) as { tree?: Part };
      const ref = tree && inFrame(tree);
      // With a short `timeout_ms` it would leave the pointer where it is.
      if (ref !== undefined && this.#isPointerOn) await this.call("scroll_to", { ref_id: ref }, signal);
    });
  }

  /** Once the pointer is away, which the programs draw. */
  async end(): Promise<void> {
    clearTimeout(this.#idle);
    this.hidePointer();
    const programs = this.#programs;
    await this.#pointing;
    if (this.#programs === programs) this.#programs = undefined;
    const { background, hand } = (await programs) ?? {};
    await Promise.all([background?.close(), hand?.close()]);
    // Another may have begun meanwhile, and shows its own.
    if (this.#isPointerOn || this.#pictures === undefined) return;
    tidyAway(this.#pictures);
    this.#pictures = undefined;
  }

  #start(): Promise<Programs> {
    return (this.#programs ??= this.#startNow());
  }

  async #startNow(): Promise<Programs> {
    const { program, holder } = this.#program;
    closeToOthers(dirname(program));
    const session = await sessionOf(program, this.#called);
    const command = [holder, program, ...(session === undefined ? [] : ["--session", session])]
      .filter((word) => word !== undefined)
      .map((word) => JSON.stringify(word));
    const server = (...more: string[]) =>
      new McpServer("computer", { command: [...command, ...more, "mcp"].join(" "), env: {} }, () => {});
    return { background: server(), hand: server("--headed"), session };
  }

  #draw(command: string, args: Record<string, unknown>): Promise<void> {
    return this.#next((signal) => this.call(command, args, signal));
  }

  /** One after the other. What does not work here is no reason not to click. */
  #next(how: (signal: AbortSignal) => Promise<unknown>): Promise<void> {
    const programs = this.#start();
    this.#pointing = this.#pointing.then(async () => {
      try {
        if ((await programs).session !== undefined) await how(AbortSignal.timeout(POINTER_MS));
      } catch {
        // Then nothing is seen of it.
      }
    });
    return this.#pointing;
  }

  #restLater(): void {
    clearTimeout(this.#idle);
    this.#idle = setTimeout(() => {
      // It begins anew when that is done.
      if (this.#running > 0) return;
      this.#onIdle();
      void this.end();
    }, IDLE_MS);
    this.#idle.unref();
  }
}

type Part = { ref_id?: string; role?: string; states?: string[]; children?: Part[] };
/** As deep as the buttons of a window's title and toolbar are. */
const FRAME_DEPTH = 4;
const SCROLLS = /scroll|web|table|outline|list|grid|browser/i;
/** Something in a window that can be used and is in nothing that scrolls. */
function inFrame({ ref_id, role = "", states, children = [] }: Part): string | undefined {
  if (SCROLLS.test(role)) return undefined;
  if (ref_id !== undefined && !states?.includes("disabled")) return ref_id;
  for (const child of children) {
    const found = inFrame(child);
    if (found !== undefined) return found;
  }
  return undefined;
}

/**
 * On Linux agent-desktop writes to the clipboard only from a folder that no other account can write to. Ubuntu lets the
 * person's group write to what is unpacked there, by whichever way Veynode was installed.
 */
function closeToOthers(folder: string): void {
  if (process.platform === "win32") return;
  try {
    const { mode } = statSync(folder);
    if (mode & 0o022) chmodSync(folder, mode & 0o7755);
  } catch {
    // Another account's, such as root's. Then only the clipboard does not work.
  }
}

/**
 * What agent-desktop keeps the refs of a seat and its pointer in. There is one for good, for an agent may come back to a
 * ref after the programs have ended. Without one all works but the pointer.
 */
async function sessionOf(program: string, called: string): Promise<string | undefined> {
  const ask = async (...args: string[]): Promise<unknown> => {
    const said = await answerOf([program, "session", ...args], process.env);
    return (JSON.parse(said?.text ?? "{}") as Envelope).data;
  };
  try {
    const { sessions } = (await ask("list")) as {
      sessions: { session_id: string; name?: string | null; ended_at?: number | null }[];
    };
    const kept = sessions.find(({ name, ended_at }) => name === called && !ended_at);
    // It would write down what agents type.
    return (kept ?? ((await ask("start", "--name", called, "--no-trace")) as { session_id: string })).session_id;
  } catch {
    return undefined;
  }
}
