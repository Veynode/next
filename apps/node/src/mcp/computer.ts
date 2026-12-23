import type { ComputerPermission, ComputerUse, ComputerUseStatus, PermissionOption } from "@veynode/protocol";

import { answerOf } from "../programs";
import { McpServer } from "./server";

/** The session whose agent uses the computer. */
export type ComputerUser = {
  sessionId: string;
  /** How the person sees on the screen who clicks there. `color`: as #rrggbb. */
  pointer: { name: string; color?: string | undefined };
  /** Asks the person in the conversation: the option they chose, or undefined when nobody answered. */
  ask: (title: string, text: string, options: PermissionOption[]) => Promise<string | undefined>;
};

/** `acts`: it does more than look. `real`: with the person's own mouse. `needs`: what the person allows by itself. */
export type Act = {
  command: string;
  args: Record<string, unknown>;
  acts?: boolean;
  real?: boolean;
  needs?: Need | undefined;
  /** How long it may take. */
  ms?: number;
};
/** `once`: it can be allowed for this time only. */
export type Need = { id: string; title: string; text: string; once: boolean };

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

const PATIENCE_MS = 20_000;
const LOOK_MS = 200;
/** Agents give up a call after a minute. They are told before that, so that they know how it stands. */
const ANSWER_MS = 45_000;
const ACT_MS = 50_000;
/** The programs end when nobody has used them this long. */
const IDLE_MS = 60_000;
/** The pointer is only there to be seen: nothing waits longer for it. */
const POINTER_MS = 3000;
const POINTER_COLOR = "#328cff";
/** What agent-desktop keeps for Veynode has this name. */
const SESSION = "veynode";

const USE: Need = {
  id: "use",
  title: "Use this computer",
  text: "The agent wants to see the apps on this computer, click in them and type. That holds for every app, in this chat, until you press Stop.",
  once: false,
};
const DECLINED = "The person did not allow this. Do not ask again, go on without it";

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
  #using: { sessionId: string; stopped: AbortController } | undefined;
  readonly #allowed = new Map<string, Set<string>>();
  readonly #declined = new Map<string, Set<string>>();
  readonly #asking = new Map<string, Promise<boolean>>();
  #isPermitted = false;
  /** The session that could not, and what it needs. The person is shown the way until it is there. */
  #blocked: { sessionId: string; missing: ComputerPermission[] } | undefined;
  #idle: Timer | undefined;
  #isPointerOn = false;
  /** Ends when what was last asked of the pointer is done. */
  #pointing = Promise.resolve();

  constructor(options: Options) {
    this.#options = options;
  }

  /** Whether agents get the tools. */
  get isOffered(): boolean {
    return this.#options.program !== undefined && this.#options.isOn();
  }

  get using(): ComputerUse | null {
    return this.#using ? { sessionId: this.#using.sessionId } : (this.#blocked ?? null);
  }

  async status(): Promise<Omit<ComputerUseStatus, "program">> {
    if (this.#options.program === undefined) return { available: false, missing: [] };
    const missing = await this.#missing();
    if (missing.length === 0) this.#unblock();
    return { available: true, missing };
  }

  /** Does it once the person and the system let it, and answers what agent-desktop did. */
  async run(
    user: ComputerUser,
    { command, args, acts = false, real = false, needs, ms = ACT_MS }: Act,
  ): Promise<unknown> {
    if (!this.isOffered) throw new Error("Computer use is turned off in Veynode's settings");
    if (!this.#isPermitted) {
      const missing = await this.#missing();
      if (missing.length > 0) {
        this.#blocked = { sessionId: user.sessionId, missing };
        this.#options.onChange(this.using);
        throw new Error(notPermitted(missing));
      }
      this.#isPermitted = true;
      this.#unblock();
    }
    await this.#allow(user, USE);
    if (needs) await this.#allow(user, needs);
    const { signal } = await this.#take(user, acts);
    if (acts) await this.#showPointer(user);
    const programs = await this.#start();
    const late = AbortSignal.timeout(ms);
    try {
      const { content } = await (real ? programs.hand : programs.background).call(`desktop_${command}`, args, {
        signal: AbortSignal.any([signal, late]),
      });
      const text = content[0]?.type === "text" ? content[0].text : "";
      return this.#read(text);
    } catch (error) {
      if (signal.aborted) throw new Error("The person stopped this", { cause: error });
      if (late.aborted)
        throw new Error("No answer in time. It may have been done all the same: look before you do it again", {
          cause: error,
        });
      throw error;
    } finally {
      this.#restLater();
    }
  }

  /** The session's turn is over: another may have the screen, and what was declined may be asked for again. */
  release(sessionId: string): void {
    this.#declined.delete(sessionId);
    if (this.#using?.sessionId === sessionId) this.#letGo();
  }

  /** The person wants it to end: what runs is given up, and nothing is allowed any more. */
  stop(sessionId: string): void {
    this.#allowed.delete(sessionId);
    if (this.#blocked?.sessionId === sessionId) this.#unblock();
    if (this.#using?.sessionId === sessionId) this.#using.stopped.abort();
    this.release(sessionId);
  }

  async close(): Promise<void> {
    clearTimeout(this.#idle);
    this.#hidePointer();
    await this.#end();
  }

  #start(): Promise<Programs> {
    return (this.#programs ??= this.#startWith(this.#options.program!));
  }

  async #startWith(program: string): Promise<Programs> {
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

  /** From its first click on, the one who has the screen has a pointer there with its name. */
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

  /** One after the other. What does not work here is no reason not to click. */
  #point(what: "enable" | "disable", args: Record<string, unknown>): Promise<void> {
    const programs = this.#start();
    this.#pointing = this.#pointing.then(async () => {
      try {
        const { background, session } = await programs;
        if (session === undefined) return;
        await background.call(`desktop_cursor_overlay_${what}`, args, { signal: AbortSignal.timeout(POINTER_MS) });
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

  /** Passes when the person allows it, now or before. Calls beside each other wait for the same answer. */
  async #allow({ sessionId, ask }: ComputerUser, { id, title, text, once }: Need): Promise<void> {
    if (this.#allowed.get(sessionId)?.has(id)) return;
    if (this.#declined.get(sessionId)?.has(id)) throw new Error(DECLINED);
    const key = JSON.stringify([sessionId, id]);
    const asking =
      this.#asking.get(key) ??
      ask(title, text, [
        ...(once ? [{ optionId: "once", name: "Allow", kind: "allow_once" as const }] : []),
        { optionId: "always", name: once ? "Always in this chat" : "Allow in this chat", kind: "allow_always" },
        { optionId: "no", name: "Decline", kind: "reject_once" },
      ])
        .then((chosen) => {
          if (chosen === "always") add(this.#allowed, sessionId, id);
          else if (chosen !== "once") add(this.#declined, sessionId, id);
          return chosen === "always" || chosen === "once";
        })
        .finally(() => this.#asking.delete(key));
    this.#asking.set(key, asking);
    let timer: Timer | undefined;
    const late = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), ANSWER_MS);
    });
    const isAllowed = await Promise.race([asking, late]).finally(() => clearTimeout(timer));
    if (isAllowed === undefined)
      throw new Error(
        "The person has not answered yet. Do the same again: it waits for the answer to the same question",
      );
    if (!isAllowed) throw new Error(DECLINED);
  }

  /** Waits a while for the screen. From then on it is this session's, until its turn ends. */
  async #take({ sessionId }: ComputerUser, acts: boolean): Promise<{ signal: AbortSignal }> {
    const until = Date.now() + (this.#options.patience ?? PATIENCE_MS);
    for (;;) {
      const other = this.#using !== undefined && this.#using.sessionId !== sessionId;
      const why = other ? "Another chat uses this computer" : this.#options.held(acts);
      if (why === undefined) break;
      if (Date.now() >= until) throw new Error(`${why}. Nothing was done. Tell the person, or wait and try again`);
      await Bun.sleep(LOOK_MS);
    }
    // Stopped while it waited.
    if (!this.#allowed.get(sessionId)?.has(USE.id)) throw new Error("The person stopped this");
    if (!this.#using) {
      this.#using = { sessionId, stopped: new AbortController() };
      this.#options.onChange(this.using);
    }
    return { signal: this.#using.stopped.signal };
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
      // Something the agent does in the background may have come after its turn.
      if (this.#using) this.#letGo();
      void this.#end();
    }, IDLE_MS);
    this.#idle.unref();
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

function add(to: Map<string, Set<string>>, sessionId: string, id: string): void {
  to.set(sessionId, (to.get(sessionId) ?? new Set()).add(id));
}

const NAMES: Record<ComputerPermission, string> = {
  accessibility: "Accessibility",
  screen_recording: "Screen Recording",
};
const notPermitted = (missing: ComputerPermission[]) =>
  `macOS does not let Veynode do this yet: ${missing.map((name) => NAMES[name]).join(" and ")} is missing. ` +
  "Tell the person to open Settings > Computer use in Veynode, which shows how to allow it. Do not try other ways";
