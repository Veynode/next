import type { ComputerPermission, ComputerUse, ComputerUseStatus } from "@veynode/protocol";
import { chmodSync, statSync } from "node:fs";
import { dirname } from "node:path";

import { answerOf } from "../programs";
import { type Ask, Consent, type Need } from "./consent";
import { McpServer } from "./server";

/** What the person lets an agent do. `get` passes once they allow it. */
export type Granted = { get: (need: Need) => Promise<void>; has: (id: string) => boolean };

type User = {
  sessionId: string;
  /** How the person sees on the screen who clicks there. `color`: as #rrggbb. */
  pointer: { name: string; color?: string | undefined };
};
/** The session of this computer whose agent uses it, or another one. */
export type OwnUser = User & { ask: Ask };
/**
 * One on another computer, where the person is asked, and where it waits. `at`: what this one is called there. `held`: why
 * it may use no screen now, for something there. `onHeld`: something keeps this one from it, there or here.
 */
type FarUser = User & {
  at: string;
  granted: Granted;
  held: string | undefined;
  onHeld: (why: string) => void;
};
export type ComputerUser = OwnUser | FarUser;

/** Undefined: it is on this one. */
export const placeOf = (user: ComputerUser): string | undefined => ("at" in user ? user.at : undefined);

/**
 * `acts`: it does more than look. `sees`: the window it looks at, where its pointer goes. `real`: with the person's own
 * mouse. `needs`: what the person allows by itself. `many`: several things one after the other, which end between two of
 * them once the person has something to decide or takes the screen.
 */
export type Act = {
  command: string;
  args: Record<string, unknown>;
  acts?: boolean;
  sees?: { app?: string | undefined; window_id?: string | undefined };
  real?: boolean;
  needs?: Need | undefined;
  many?: boolean;
  /** How long it may take. */
  ms?: number;
};

type Options = {
  /** The program agent-desktop. Undefined where there is none. */
  program: string | undefined;
  /** The program with the permissions of macOS, which starts it. */
  holder?: string | undefined;
  isOn: () => boolean;
  /** Why no agent may do anything on the screen now, in words for it. `acts`: it wants to do more than look. */
  held: (acts: boolean) => string | undefined;
  onChange: (using: ComputerUse | null) => void;
  /** How long an agent waits for the screen before it is told why it cannot have it. */
  patience?: number;
};

export const PATIENCE_MS = 20_000;
export const LOOK_MS = 200;
const ACT_MS = 50_000;
/** The programs end when nobody has used them this long. */
const IDLE_MS = 60_000;
/** The pointer is only there to be seen: nothing waits longer for it. */
const POINTER_MS = 3000;
export const POINTER_COLOR = "#328cff";
/** What agent-desktop keeps for Veynode has this name. */
const SESSION = "veynode";

/** Without this nothing is done, whatever else is allowed. */
export const USE = "use";
const useOf = (at = "this computer"): Need => ({
  id: USE,
  title: `Use ${at}`,
  text: `The agent wants to see the apps on ${at}, click in them and type. That holds for every app, in this chat, until you press Stop.`,
  once: false,
});
export const STOPPED = "The person stopped this";
/** An agent that has waited for the screen long enough hears this. */
export const heldBy = (why: string) => `${why}. Nothing was done. Tell the person, or wait and try again`;

/** What an agent-desktop command says. */
type Envelope = { ok: boolean; data?: unknown; error?: { code?: string } };

/**
 * `hand` moves the real mouse. It is a program of its own, for one never becomes the other. `session`: what both know
 * together, the refs and the pointer.
 */
type Programs = { background: McpServer; hand: McpServer; session: string | undefined };

/**
 * The apps of this computer for the agents, by way of agent-desktop, which finds what is in a window as a screen reader
 * does and works in the background. Here is who may: only with the person's word, one session at a time, and not while
 * the person has something to decide or has the screen themselves. Then nobody looks either: they may type a password.
 */
export class Computer {
  readonly #options: Options;
  #programs: Promise<Programs> | undefined;
  #using: { sessionId: string } | undefined;
  /** Ends what a session does, also what has outlived its turn. */
  readonly #stops = new Map<string, AbortController>();
  /** By session. */
  readonly #consents = new Map<string, Consent>();
  #isPermitted = false;
  /** The session that could not, and what it needs. The person is shown the way until it is there. */
  #blocked: { sessionId: string; missing: ComputerPermission[] } | undefined;
  #idle: Timer | undefined;
  /** How many calls the programs work at. */
  #running = 0;
  #isPointerOn = false;
  /** Ends when what was last asked of the pointer is done. */
  #pointing = Promise.resolve();

  constructor(options: Options) {
    this.#options = options;
  }

  /** Whether there is anything for this on this kind of computer. */
  get isThere(): boolean {
    return this.#options.program !== undefined;
  }

  /** Whether agents may use it. */
  get isOffered(): boolean {
    return this.isThere && this.#options.isOn();
  }

  get using(): ComputerUse | null {
    return this.#using ? { sessionId: this.#using.sessionId } : (this.#blocked ?? null);
  }

  async status(): Promise<Omit<ComputerUseStatus, "program">> {
    if (!this.isThere) return { available: false, missing: [] };
    const missing = await this.#missing();
    if (missing.length === 0) this.#unblock();
    return { available: true, missing };
  }

  /** Does it once the person and the system let it, and answers what agent-desktop did. */
  async run(
    user: ComputerUser,
    { command, args, acts = false, sees, real = false, needs, many = false, ms = ACT_MS }: Act,
  ): Promise<unknown> {
    const at = placeOf(user);
    if (!this.isThere) throw new Error(`${at ?? "This computer"} has no apps that agents can use`);
    if (!this.isOffered) throw new Error(`Computer use is turned off in Veynode's settings${on(at)}`);
    if (!this.#isPermitted) {
      const missing = await this.#missing();
      if (missing.length > 0) {
        this.#blocked = { sessionId: user.sessionId, missing };
        this.#options.onChange(this.using);
        throw new Error(notPermitted(missing, at));
      }
      this.#isPermitted = true;
      this.#unblock();
    }
    const granted = "granted" in user ? user.granted : this.#grantedTo(user);
    await granted.get(useOf(at));
    if (needs) await granted.get(needs);
    const { signal } = await this.#take(user, granted, acts);
    // They may be about to end, for this session has done nothing for a while.
    clearTimeout(this.#idle);
    if (acts) await this.#showPointer(user);
    const programs = await this.#start();
    this.#running++;
    const late = AbortSignal.timeout(ms);
    const held = new AbortController();
    const watch = many
      ? setInterval(() => {
          const why = this.#options.held(acts);
          if (why !== undefined) held.abort(why);
        }, LOOK_MS)
      : undefined;
    try {
      const { content } = await (real ? programs.hand : programs.background).call(`desktop_${command}`, args, {
        signal: AbortSignal.any([signal, late, held.signal]),
      });
      const text = content[0]?.type === "text" ? content[0].text : "";
      const said = this.#read(text);
      if (sees && this.#using?.sessionId === user.sessionId) this.#pointAt(user, sees);
      return said;
    } catch (error) {
      if (signal.aborted) throw new Error(STOPPED, { cause: error });
      if (held.signal.aborted)
        throw new Error(`${held.signal.reason}. Some of the steps were done: look before you go on`, { cause: error });
      if (late.aborted)
        throw new Error("No answer in time. It may have been done all the same: look before you do it again", {
          cause: error,
        });
      throw error;
    } finally {
      clearInterval(watch);
      this.#running--;
      this.#restLater();
    }
  }

  /** The session's turn is over: another may have the screen, and what was declined may be asked for again. */
  release(sessionId: string): void {
    this.#consents.get(sessionId)?.release();
    if (this.#using?.sessionId === sessionId) this.#letGo();
  }

  /** The person wants it to end: what runs is given up, and nothing is allowed any more. */
  stop(sessionId: string): void {
    if (this.#blocked?.sessionId === sessionId) this.#unblock();
    this.giveUp(sessionId);
  }

  /** The same, but what the system does not permit yet is still shown. */
  giveUp(sessionId: string): void {
    this.#consents.get(sessionId)?.revoke();
    this.#stops.get(sessionId)?.abort();
    this.#stops.delete(sessionId);
    this.release(sessionId);
  }

  async close(): Promise<void> {
    clearTimeout(this.#idle);
    this.#hidePointer();
    await this.#end();
  }

  #grantedTo({ sessionId, ask }: OwnUser): Granted {
    const consent = this.#consents.get(sessionId) ?? new Consent();
    this.#consents.set(sessionId, consent);
    return { get: (need) => consent.get(ask, need), has: (id) => consent.has(id) };
  }

  #start(): Promise<Programs> {
    return (this.#programs ??= this.#startWith(this.#options.program!));
  }

  async #startWith(program: string): Promise<Programs> {
    closeToOthers(dirname(program));
    const session = await sessionOf(program);
    const command = [this.#options.holder, program, ...(session === undefined ? [] : ["--session", session])]
      .filter((word) => word !== undefined)
      .map((word) => JSON.stringify(word));
    const server = (...more: string[]) =>
      new McpServer("computer", { command: [...command, ...more, "mcp"].join(" "), env: {} }, () => {});
    return { background: server(), hand: server("--headed"), session };
  }

  /** Once the pointer is away, which they draw. */
  async #end(): Promise<void> {
    const programs = this.#programs;
    this.#programs = undefined;
    await this.#pointing;
    const { background, hand } = (await programs) ?? {};
    await Promise.all([background?.close(), hand?.close()]);
  }

  /** From its first look at a window or click on, the one who has the screen has a pointer there with its name. */
  #showPointer({ pointer: { name, color = POINTER_COLOR } }: ComputerUser): Promise<void> {
    if (this.#isPointerOn) return this.#pointing;
    this.#isPointerOn = true;
    // The most words it takes: by itself it would cut a name after six.
    return this.#point("enable", { label: name, max_words: 12, accent: color, rim: "#ffffff" });
  }

  #hidePointer(): void {
    if (!this.#isPointerOn) return;
    this.#isPointerOn = false;
    void this.#point("disable", {});
  }

  /**
   * agent-desktop moves the pointer only to what it does something with. To bring into view what is there already does
   * nothing but that, so it is something of the window's frame, which nothing scrolls.
   */
  #pointAt(user: ComputerUser, window: NonNullable<Act["sees"]>): void {
    void this.#showPointer(user);
    void this.#draw(async (call) => {
      if (!this.#isPointerOn) return;
      const { content } = await call("snapshot", { ...window, compact: true, max_depth: FRAME_DEPTH });
      const { tree } = this.#read(content[0]?.type === "text" ? content[0].text : "") as { tree?: Part };
      const ref = tree && inFrame(tree);
      // With a short `timeout_ms` it would leave the pointer where it is.
      if (ref !== undefined && this.#isPointerOn) await call("scroll_to", { ref_id: ref });
    });
  }

  #point(what: "enable" | "disable", args: Record<string, unknown>): Promise<void> {
    return this.#draw((call) => call(`cursor_overlay_${what}`, args));
  }

  /** One after the other. What does not work here is no reason not to click. */
  #draw(
    how: (call: (command: string, args: Record<string, unknown>) => ReturnType<McpServer["call"]>) => Promise<unknown>,
  ) {
    const programs = this.#start();
    this.#pointing = this.#pointing.then(async () => {
      try {
        const { background, session } = await programs;
        if (session === undefined) return;
        const signal = AbortSignal.timeout(POINTER_MS);
        await how((command, args) => background.call(`desktop_${command}`, args, { signal }));
      } catch {
        // Then nothing is seen of it.
      }
    });
    return this.#pointing;
  }

  #read(text: string): unknown {
    let said: Envelope;
    try {
      said = JSON.parse(text) as Envelope;
    } catch {
      // It says so when it did not understand the call.
      throw new Error(text || "agent-desktop said nothing");
    }
    if (said.ok) return said.data;
    // Taken back in the system's settings since.
    if (said.error?.code === "PERM_DENIED") this.#isPermitted = false;
    throw new Error(JSON.stringify(said.error));
  }

  async #missing(): Promise<ComputerPermission[]> {
    const { background } = await this.#start();
    const { content } = await background.call("desktop_permissions", {});
    this.#restLater();
    const said = this.#read(content[0]?.type === "text" ? content[0].text : "") as Record<string, { state?: string }>;
    return (["accessibility", "screen_recording"] as const).filter((name) => said[name]?.state === "denied");
  }

  /** Waits a while for the screen. From then on it is this session's, until its turn ends. */
  async #take(user: ComputerUser, granted: Granted, acts: boolean): Promise<{ signal: AbortSignal }> {
    const { sessionId } = user;
    const until = Date.now() + (this.#options.patience ?? PATIENCE_MS);
    for (;;) {
      const other = this.#using !== undefined && this.#using.sessionId !== sessionId;
      const why = other
        ? `Another chat uses ${placeOf(user) ?? "this computer"}`
        : (("held" in user ? user.held : undefined) ?? this.#options.held(acts));
      // From here on nothing may wait until it is this session's, or two could find it free.
      if (why === undefined) break;
      if ("onHeld" in user) user.onHeld(why);
      if ("onHeld" in user || Date.now() >= until) throw new Error(heldBy(why));
      await Bun.sleep(LOOK_MS);
    }
    // Stopped while it waited.
    if (!granted.has(USE)) throw new Error(STOPPED);
    if (!this.#using) {
      this.#using = { sessionId };
      this.#options.onChange(this.using);
    }
    const stop = this.#stops.get(sessionId) ?? new AbortController();
    this.#stops.set(sessionId, stop);
    return stop;
  }

  #unblock(): void {
    if (!this.#blocked) return;
    this.#blocked = undefined;
    this.#options.onChange(this.using);
  }

  #letGo(): void {
    this.#using = undefined;
    this.#hidePointer();
    this.#options.onChange(this.using);
  }

  #restLater(): void {
    clearTimeout(this.#idle);
    this.#idle = setTimeout(() => {
      // It begins anew when that is done.
      if (this.#running > 0) return;
      // Something the agent does in the background may have come after its turn.
      if (this.#using) this.#letGo();
      void this.#end();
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

/** Behind what happens on another computer than the agent's. */
export const on = (at: string | undefined): string => (at === undefined ? "" : ` on ${at}`);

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
 * What agent-desktop keeps the refs of Veynode and its pointer in. There is one for good, for an agent may come back to a
 * ref after the programs have ended. Without one all works but the pointer.
 */
async function sessionOf(program: string): Promise<string | undefined> {
  const ask = async (...args: string[]): Promise<unknown> => {
    const said = await answerOf([program, "session", ...args], process.env);
    return (JSON.parse(said?.text ?? "{}") as Envelope).data;
  };
  try {
    const { sessions } = (await ask("list")) as {
      sessions: { session_id: string; name?: string | null; ended_at?: number | null }[];
    };
    const kept = sessions.find(({ name, ended_at }) => name === SESSION && !ended_at);
    // It would write down what agents type.
    return (kept ?? ((await ask("start", "--name", SESSION, "--no-trace")) as { session_id: string })).session_id;
  } catch {
    return undefined;
  }
}

const NAMES: Record<ComputerPermission, string> = {
  accessibility: "Accessibility",
  screen_recording: "Screen Recording",
};
const notPermitted = (missing: ComputerPermission[], at: string | undefined) =>
  `macOS does not let Veynode do this yet: ${missing.map((name) => NAMES[name]).join(" and ")} is missing. ` +
  `Tell the person to open Settings > Computer use in Veynode${on(at)}, which shows how to allow it. Do not try other ways`;
