import type { ComputerPermission, ComputerUse, ComputerUseStatus } from "@veynode/protocol";

import { type Envelope, type Pointer, Seat, type Seen } from "./computer-seat";
import { Allowances } from "./allowances";
import { type Ask, Consent, type Need } from "./consent";

/** What the person lets an agent do. `get` passes once they allow it. */
export type Granted = { get: (need: Need) => Promise<void>; has: (id: string) => boolean };

type User = {
  sessionId: string;
  pointer: Pointer;
};
/** The session of this computer whose agent uses it, or another one. */
export type OwnUser = User & { ask: Ask };
/**
 * One on another computer, where the person is asked, and where it waits. `at`: what this one is called there. `held`: why
 * it may use no screen now, for something there. `onHeld`: something keeps this one from it, there or here. `onAct`: from
 * now on something may have been done.
 */
type FarUser = User & {
  at: string;
  granted: Granted;
  held: string | undefined;
  onHeld: (why: string) => void;
  onAct: () => void;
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
  sees?: Seen;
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
  /** What the person allows that session here is another now. */
  onAllowed?: (sessionId: string) => void;
  /** How long an agent waits for the screen before it is told why it cannot have it. */
  patience?: number;
};

export const PATIENCE_MS = 20_000;
export const LOOK_MS = 200;
const ACT_MS = 50_000;
/** What agent-desktop keeps for Veynode has this name. */
const SESSION = "veynode";
/** Each has programs of its own, and in agent-desktop they wait for each other. */
const MOST_AT_ONCE = 4;
const MOST_KNOWN = 1000;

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

/**
 * The apps of this computer for the agents, by way of agent-desktop, which finds what is in a window as a screen reader
 * does and works in the background. Here is who may: only with the person's word, one session at a time in each app, and
 * not while the person has something to decide or has the screen themselves. Then nobody looks either: they may type a password.
 */
export class Computer {
  readonly #options: Options;
  readonly #seats: Seat[] = [];
  /** Those at work, by session. `apps`: where they did something, in small letters, theirs until their turn ends. */
  readonly #using = new Map<string, { seat: Seat; apps: Set<string> }>();
  /** Where a session was last, for its refs are there. */
  readonly #before = new Map<string, Seat>();
  /** The app of a window or of a snapshot, by its id. */
  readonly #appOf = new Map<string, string>();
  /** Ends what a session does, also what has outlived its turn. */
  readonly #stops = new Map<string, AbortController>();
  /** By session. */
  readonly #consents = new Map<string, Consent>();
  #isPermitted = false;
  /** The session that could not, and what it needs. The person is shown the way until it is there. */
  #blocked: { sessionId: string; missing: ComputerPermission[] } | undefined;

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
    const [sessionId, ...others] = this.#using.keys();
    if (sessionId === undefined) return this.#blocked ?? null;
    return { sessionId, ...(others.length > 0 && { others }) };
  }

  async status(): Promise<Omit<ComputerUseStatus, "program">> {
    if (!this.isThere) return { available: false, missing: [] };
    const missing = await this.#missing();
    if (missing.length === 0) this.#unblock();
    return { available: true, missing };
  }

  /** Does it once the person and the system let it, and answers what agent-desktop did. */
  async run(user: ComputerUser, act: Act): Promise<unknown> {
    const { command, args, sees, real } = act;
    return await this.#let(user, act, this.#appsOf(args), async (signal, seat) => {
      const said = this.#read(await seat.call(command, args, signal, real));
      this.#learn(args, said);
      if (sees && this.#using.get(user.sessionId)?.seat === seat) seat.pointAt(user.pointer, sees);
      return said;
    });
  }

  /** Lets it do something in an app by another way, by the same rules. `signal` ends it. */
  async let<T>(
    user: ComputerUser,
    { app, needs, ms }: { app: string; needs: Need; ms: number },
    how: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    return await this.#let(user, { acts: true, many: true, needs, ms }, [app], how);
  }

  async #let<T>(
    user: ComputerUser,
    { acts = false, needs, many = false, ms = ACT_MS }: Pick<Act, "acts" | "needs" | "many" | "ms">,
    apps: string[],
    how: (signal: AbortSignal, seat: Seat) => Promise<T>,
  ): Promise<T> {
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
    const { stop, seat } = await this.#take(user, granted, acts, apps);
    const { signal } = stop;
    return await seat.during(async () => {
      if (acts) await seat.showPointer(user.pointer);
      if (acts && "onAct" in user) user.onAct();
      const late = AbortSignal.timeout(ms);
      const held = new AbortController();
      const watch = many
        ? setInterval(() => {
            const why = this.#options.held(acts);
            if (why !== undefined) held.abort(why);
          }, LOOK_MS)
        : undefined;
      try {
        return await how(AbortSignal.any([signal, late, held.signal]), seat);
      } catch (error) {
        if (signal.aborted) throw new Error(STOPPED, { cause: error });
        if (held.signal.aborted)
          throw new Error(`${held.signal.reason}. Some of the steps were done: look before you go on`, {
            cause: error,
          });
        if (late.aborted)
          throw new Error("No answer in time. It may have been done all the same: look before you do it again", {
            cause: error,
          });
        throw error;
      } finally {
        clearInterval(watch);
      }
    });
  }

  /** The session's turn is over: another may have the screen, and what was declined may be asked for again. */
  release(sessionId: string): void {
    this.#consents.get(sessionId)?.release();
    if (this.#using.has(sessionId)) this.#letGo(sessionId);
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
    await Promise.all(this.#seats.map((seat) => seat.end()));
  }

  /** What the person lets the agent of that session do, once they were asked. */
  consentOf(sessionId: string): Consent | undefined {
    return this.#consents.get(sessionId);
  }

  #grantedTo({ sessionId, ask }: OwnUser): Granted {
    const consent =
      this.#consents.get(sessionId) ?? new Consent(new Allowances(() => this.#options.onAllowed?.(sessionId)));
    this.#consents.set(sessionId, consent);
    return { get: (need) => consent.get(ask, need), has: (id) => consent.has(id) };
  }

  /** One that nobody has, and the one it had before if that is so. */
  #seatFor(sessionId: string): Seat {
    const taken = new Set([...this.#using.values()].map(({ seat }) => seat));
    const before = this.#before.get(sessionId);
    const seat =
      before && !taken.has(before) ? before : (this.#seats.find((one) => !taken.has(one)) ?? this.#addSeat());
    this.#before.set(sessionId, seat);
    return seat;
  }

  #addSeat(): Seat {
    const { program, holder } = this.#options;
    const nth = this.#seats.length + 1;
    const seat = new Seat(nth === 1 ? SESSION : `${SESSION}-${nth}`, { program: program!, holder }, () => {
      // Something the agent does in the background may have come after its turn.
      for (const [sessionId, one] of this.#using) if (one.seat === seat) this.#letGo(sessionId);
    });
    this.#seats.push(seat);
    return seat;
  }

  /** The apps that a command does something in, as far as is known. */
  #appsOf({ app, window_id, commands_json, ...args }: Record<string, unknown>): string[] {
    const refs = [args.ref_id, args.from, args.to, args.element, args.root].filter((ref) => typeof ref === "string");
    const inside =
      typeof commands_json === "string"
        ? (JSON.parse(commands_json) as { args: Record<string, unknown> }[]).flatMap((one) => this.#appsOf(one.args))
        : [];
    const known = [window_id, ...refs.map(snapshotOf)].map((id) => this.#appOf.get(String(id)));
    return [typeof app === "string" ? app : undefined, ...known, ...inside].filter((name) => name !== undefined);
  }

  /** Which app the windows and refs of an answer are of. */
  #learn(args: Record<string, unknown>, said: unknown): void {
    const keep = (id: string | undefined, app: string | undefined) => {
      if (id === undefined || app === undefined) return;
      this.#appOf.delete(id);
      this.#appOf.set(id, app);
      if (this.#appOf.size > MOST_KNOWN) this.#appOf.delete(this.#appOf.keys().next().value!);
    };
    if (Array.isArray(said)) {
      for (const { id, app_name } of said as { id?: string; app_name?: string }[]) keep(id, app_name);
      return;
    }
    const { app = this.#appsOf(args)[0], window } = (said ?? {}) as { app?: string; window?: { id?: string } };
    keep(window?.id, app);
    const [ref] = JSON.stringify(said)?.match(/@\w+:e\d+/) ?? [];
    if (ref !== undefined) keep(snapshotOf(ref), app);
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
    const seat = this.#seats[0] ?? this.#addSeat();
    const said = this.#read(await seat.during(() => seat.call("permissions", {}))) as Record<
      string,
      { state?: string }
    >;
    return (["accessibility", "screen_recording"] as const).filter((name) => said[name]?.state === "denied");
  }

  /** Waits a while until it may. What it does something in is from then on this session's, until its turn ends. */
  async #take(user: ComputerUser, granted: Granted, acts: boolean, apps: string[]) {
    const { sessionId } = user;
    const until = Date.now() + (this.#options.patience ?? PATIENCE_MS);
    for (;;) {
      const why =
        this.#takenBy(sessionId, acts ? apps : [], placeOf(user)) ??
        ("held" in user ? user.held : undefined) ??
        this.#options.held(acts);
      // From here on nothing may wait until it is this session's, or two could find it free.
      if (why === undefined) break;
      if ("onHeld" in user) user.onHeld(why);
      if ("onHeld" in user || Date.now() >= until) throw new Error(heldBy(why));
      await Bun.sleep(LOOK_MS);
    }
    // Stopped while it waited.
    if (!granted.has(USE)) throw new Error(STOPPED);
    let using = this.#using.get(sessionId);
    if (!using) {
      using = { seat: this.#seatFor(sessionId), apps: new Set() };
      this.#using.set(sessionId, using);
      this.#options.onChange(this.using);
    }
    if (acts) for (const app of apps) using.apps.add(app.toLowerCase());
    const stop = this.#stops.get(sessionId) ?? new AbortController();
    this.#stops.set(sessionId, stop);
    return { stop, seat: using.seat };
  }

  /** Two in one app would click into what the other one does. */
  #takenBy(sessionId: string, apps: string[], at = "this computer"): string | undefined {
    for (const [other, { apps: theirs }] of this.#using) {
      const app = other === sessionId ? undefined : apps.find((one) => theirs.has(one.toLowerCase()));
      if (app !== undefined) return `Another chat uses ${app} on ${at}`;
    }
    return !this.#using.has(sessionId) && this.#using.size >= MOST_AT_ONCE
      ? `${MOST_AT_ONCE} other chats use ${at}`
      : undefined;
  }

  #unblock(): void {
    if (!this.#blocked) return;
    this.#blocked = undefined;
    this.#options.onChange(this.using);
  }

  #letGo(sessionId: string): void {
    const using = this.#using.get(sessionId);
    this.#using.delete(sessionId);
    using?.seat.hidePointer();
    this.#options.onChange(this.using);
  }
}

/** A ref is good for one snapshot, whose id it begins with. */
const snapshotOf = (ref: string): string => ref.slice(1).split(":")[0]!;

/** Behind what happens on another computer than the agent's. */
export const on = (at: string | undefined): string => (at === undefined ? "" : ` on ${at}`);

const NAMES: Record<ComputerPermission, string> = {
  accessibility: "Accessibility",
  screen_recording: "Screen Recording",
};
const notPermitted = (missing: ComputerPermission[], at: string | undefined) =>
  `macOS does not let Veynode do this yet: ${missing.map((name) => NAMES[name]).join(" and ")} is missing. ` +
  `Tell the person to open Settings > Computer use in Veynode${on(at)}, which shows how to allow it. Do not try other ways`;
