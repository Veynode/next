import type { ComputerPermission, ComputerUse, ComputerUseStatus } from "@veynode/protocol";

import { type AskDesktop, isInside, type Kept, Limits, type Window } from "./computer-limits";
import { type Envelope, type Pointer, Seat, type Seen } from "./computer-seat";
import { Allowances } from "./allowances";
import { type Ask, Consent, type Need } from "./consent";

/** What the person lets an agent do. `get` passes once they allow it. */
export type Granted = { get: (need: Need) => Promise<void>; has: (id: string) => boolean };

type User = {
  sessionId: string;
  pointer: Pointer;
};
/**
 * The session of this computer whose agent uses it, or another one. `isBypassed`: whether the person lets it do all
 * without a question now.
 */
export type OwnUser = User & { ask: Ask; isBypassed?: () => boolean };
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
  /** The agent is told the titles of the windows it answers. */
  titled?: boolean;
  /** How long it may take. */
  ms?: number;
};

type Options = {
  /** The program agent-desktop. Undefined where there is none. */
  program: string | undefined;
  /** The program with the permissions of macOS, which starts it. */
  holder?: string | undefined;
  isOn: () => boolean;
  /** What is not for agents, whatever else they may do. */
  kept: Kept;
  /** Why no agent may do anything on the screen now, in words for it. `acts`: it wants to do more than look. */
  held: (acts: boolean) => string | undefined;
  onChange: (using: ComputerUse | null) => void;
  /** An agent does something in a window, or looks at it: `display` may be another one now. */
  onPlace?: () => void;
  /** What the person allows that session here is another now. */
  onAllowed?: (sessionId: string) => void;
  /** How long an agent waits for the screen before it is told why it cannot have it. */
  patience?: number;
};

export const PATIENCE_MS = 20_000;
export const LOOK_MS = 200;
const ACT_MS = 50_000;
/** Whether something is over the window of a pointer is looked at so often, until the pointer has faded by itself. */
const COVERED_MS = 1_000;
/** A busy computer takes long to say it, and nobody waits for that but the watch itself. */
const WATCH_MS = 3_000;
const FADED_MS = 7_000;
/** The person waits for the screen so long at most until it is known which display is the right one. */
const DISPLAY_MS = 2_000;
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
  text: `The agent wants to see the apps on ${at}, click in them and type. That holds for every app but Veynode, in this chat, until you press Stop.`,
  once: false,
  bypassed: true,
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
  /**
   * Those at work, by session. `apps`: where they did something, in small letters, theirs until their turn ends. `at`:
   * where they did something or looked last. `cover`: whether something is over that window, as long as it is watched.
   */
  readonly #using = new Map<string, { seat: Seat; apps: Set<string>; at?: Seen; watch?: Timer; cover?: Cover }>();
  /** Where a session was last, for its refs are there. */
  readonly #before = new Map<string, Seat>();
  readonly #limits = new Map<Seat, Limits>();
  /** Where a window or a snapshot is, by its id. A snapshot of a menu is of no window: that is "". */
  readonly #placeOf = new Map<string, { app: string; window_id: string | undefined }>();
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

  /**
   * The display with the window that the agent is at, as the system numbers it. Of several agents it is the one that
   * began first, or the picture would go to and fro between them.
   */
  async display(): Promise<string | undefined> {
    const one = [...this.#using.values()].find(({ at }) => at !== undefined);
    if (!one?.at) return undefined;
    const { seat, at } = one;
    const signal = AbortSignal.timeout(DISPLAY_MS);
    return await seat.during(async () => {
      const ask = this.#asker(seat, signal);
      const [windows, displays] = await Promise.all([ask("list_windows", {}), ask("list_displays", {})]);
      return displayOf(at, windows as Placed[], displays as Display[]);
    });
  }

  async status(): Promise<Omit<ComputerUseStatus, "program">> {
    if (!this.isThere) return { available: false, missing: [] };
    const missing = await this.#missing();
    if (missing.length === 0) this.#unblock();
    return { available: true, missing };
  }

  /** Does it once the person and the system let it, and answers what agent-desktop did. */
  async run(user: ComputerUser, act: Act): Promise<unknown> {
    const { command, args, acts = false, sees, real, titled } = act;
    return await this.#let(user, { ...act, at: this.#placeIn(args) }, this.#appsOf(args), async (signal, seat) => {
      const ask = this.#asker(seat, signal);
      const limits = this.#limits.get(seat)!;
      const check = async (inside: Record<string, unknown>) => {
        const places = await this.#placesOf(ask, limits, inside);
        const each = new Map(places.map((place) => [`${place.app} ${place.window_id}`, place]));
        for (const place of each.values()) await limits.check(ask, place, acts);
        signal.throwIfAborted();
      };
      const isKept = isInside(command) && limits.isAny(acts);
      const call = async (args: Record<string, unknown>) => {
        if (isKept) await check(args);
        return this.#read(await seat.call(command, args, signal, real));
      };
      const isBrowser = (app: string) => limits.isBrowser(ask, app);
      this.#goTo(user.sessionId, this.#placeIn(args));
      let said = command === "batch" ? await this.#inSteps(args, call, isBrowser, signal) : await call(args);
      this.#learn(args, said);
      const { window } = (said ?? {}) as Snapshot;
      this.#goTo(user.sessionId, window?.id === undefined ? this.#placeIn(args) : { window_id: window.id });
      if (titled) said = await limits.withoutTitles(ask, said as Window[]);
      // The page may have become another one meanwhile.
      if (isKept && !acts) await check(args);
      if (sees && this.#using.get(user.sessionId)?.seat === seat && !(await this.#isCovered(seat, sees)))
        seat.pointAt(user.pointer, sees);
      return said;
    });
  }

  /** Lets it do something in an app by another way, by the same rules. `signal` ends it. */
  async let<T>(
    user: ComputerUser,
    { app, needs, ms }: { app: string; needs: Need; ms: number },
    how: (signal: AbortSignal, checkPages: (urls: string[]) => void) => Promise<T>,
  ): Promise<T> {
    return await this.#let(user, { acts: true, many: true, needs, ms, at: { app } }, [app], async (signal, seat) => {
      const limits = this.#limits.get(seat)!;
      await limits.checkApp(this.#asker(seat, signal), app);
      this.#goTo(user.sessionId, { app });
      return await how(signal, (urls) => limits.checkPages(urls));
    });
  }

  #asker(seat: Seat, signal: AbortSignal): AskDesktop {
    return async (command, args) => this.#read(await seat.call(command, args, signal));
  }

  /** In a browser a step can lead to another page, so each is by itself there, with what waits for it. */
  async #inSteps(
    { commands_json, timeout_ms, ...args }: Record<string, unknown>,
    call: (args: Record<string, unknown>) => Promise<unknown>,
    isBrowser: (app: string) => Promise<boolean>,
    signal: AbortSignal,
  ): Promise<unknown> {
    const until = Date.now() + Number(timeout_ms);
    const apps = [...new Set(this.#appsOf({ commands_json }))];
    if (!(await Promise.all(apps.map(isBrowser))).includes(true))
      return await call({ commands_json, timeout_ms, ...args });
    const steps: { command: string }[][] = [];
    for (const entry of JSON.parse(String(commands_json)) as { command: string }[])
      if (entry.command === "wait" && steps.length > 0) steps.at(-1)!.push(entry);
      else steps.push([entry]);
    const results: { ok: boolean }[] = [];
    for (const step of steps) {
      const left = { commands_json: JSON.stringify(step), timeout_ms: Math.max(until - Date.now(), 1), ...args };
      try {
        const said = (await call(left)) as { results?: { ok: boolean }[] };
        results.push(...(said.results ?? []));
      } catch (error) {
        // The agent has to hear what was done before.
        if (results.length === 0 || signal.aborted) throw error;
        results.push({ ok: false, ...{ error: (error as Error).message } });
      }
      if (results.some(({ ok }) => !ok)) break;
    }
    return { results };
  }

  async #let<T>(
    user: ComputerUser,
    {
      acts = false,
      needs,
      many = false,
      ms = ACT_MS,
      at: goal,
    }: Pick<Act, "acts" | "needs" | "many" | "ms"> & { at?: Seen | undefined },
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
      if (acts) {
        if (await this.#isCoveredNow(user.sessionId, seat, goal)) seat.hidePointer();
        else await seat.showPointer(user.pointer);
      }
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
        this.#watchCover(user.sessionId);
      }
    });
  }

  /**
   * Whether the person cannot see that window, so that a pointer would be over something else. agent-desktop draws it
   * over all there is, and says of the windows only which is in front: that one has to be over most of it. Goes once
   * agent-desktop draws it right above the window: github.com/vercel-labs/agent-desktop/pull/968. Undefined: it did not say.
   */
  async #isCovered(seat: Seat, at: Seen | undefined, ms = COVERED_MS): Promise<boolean | undefined> {
    if (!at) return false;
    try {
      const ask = this.#asker(seat, AbortSignal.timeout(ms));
      return isCovered(at, (await ask("list_windows", {})) as Placed[]);
    } catch {
      return undefined;
    }
  }

  /** The same for one that is about to act. Whoever clicks again and again in one window does not wait for it each time. */
  async #isCoveredNow(sessionId: string, seat: Seat, at: Seen | undefined): Promise<boolean> {
    const using = this.#using.get(sessionId);
    const known = using?.cover;
    if (known && at && Date.now() < known.until && isSame(known.at, at)) return known.isCovered;
    const covered = (await this.#isCovered(seat, at)) ?? false;
    if (using && at) using.cover = { at, isCovered: covered, until: Date.now() + FADED_MS };
    return covered;
  }

  /** The person may bring another window to the front, or away from there, while the agent is at work. */
  #watchCover(sessionId: string): void {
    const using = this.#using.get(sessionId);
    if (!using) return;
    clearTimeout(using.watch);
    const until = Date.now() + FADED_MS;
    const { seat, cover } = using;
    if (cover) cover.until = until;
    const look = async () => {
      const at = cover?.at ?? using.at;
      if (this.#using.get(sessionId) !== using || (!cover && !seat.isPointerOn)) return;
      const watch = using.watch;
      const covered = await this.#isCovered(seat, at, WATCH_MS);
      if (cover && covered !== undefined) cover.isCovered = covered;
      // Something was done meanwhile, which goes on watching.
      if (using.watch !== watch || this.#using.get(sessionId) !== using) return;
      if (covered) seat.hidePointer();
      if (Date.now() < until && (cover || !covered)) later();
    };
    const later = () => {
      using.watch = setTimeout(() => void look(), COVERED_MS);
      using.watch.unref();
    };
    later();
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

  #grantedTo({ sessionId, ask, isBypassed = () => false }: OwnUser): Granted {
    const consent =
      this.#consents.get(sessionId) ?? new Consent(new Allowances(() => this.#options.onAllowed?.(sessionId)));
    this.#consents.set(sessionId, consent);
    consent.isBypassed = isBypassed;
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
    this.#limits.set(seat, new Limits(this.#options.kept));
    return seat;
  }

  /** The apps that a command does something in, as far as is known. */
  #appsOf({ app, window_id, commands_json, ...args }: Record<string, unknown>): string[] {
    const inside = entriesOf(commands_json).flatMap((one) => this.#appsOf(one));
    const known = [window_id, ...refsOf(args).map(snapshotOf)].map((id) => this.#placeOf.get(String(id))?.app);
    return [typeof app === "string" ? app : undefined, ...known, ...inside].filter((name) => name !== undefined);
  }

  /** Where a command does something or looks. Of a ref that is not known any more agent-desktop is asked. */
  async #placesOf(
    ask: AskDesktop,
    limits: Limits,
    { commands_json, ...args }: Record<string, unknown>,
  ): Promise<Seen[]> {
    const { app, window_id, ms, window: title } = args;
    // It only waits: for some time, or for a window that is not there yet.
    if (ms !== undefined || title !== undefined) return [];
    const places: Seen[] = [];
    for (const one of entriesOf(commands_json)) places.push(...(await this.#placesOf(ask, limits, one)));
    for (const ref of refsOf(args)) {
      const id = snapshotOf(ref);
      const known = this.#placeOf.get(id);
      if (!known || (known.window_id === undefined && (await limits.isBrowser(ask, known.app)))) {
        const { app, window } = (await ask("snapshot", { root: ref, max_depth: 1 })) as Snapshot;
        this.#keep(id, app, window?.id ?? "");
      }
      const place = this.#placeOf.get(id);
      if (place) places.push({ app: place.app, window_id: place.window_id || undefined });
    }
    if (typeof window_id === "string") {
      if (!this.#placeOf.has(window_id)) this.#learn({}, await ask("list_windows", {}));
      places.push({ app: this.#placeOf.get(window_id)?.app, window_id });
    } else if (typeof app === "string") places.push({ app });
    else if (commands_json === undefined && refsOf(args).length === 0) places.push({});
    return places;
  }

  /** Where a command does something or looks, as far as is known: of several the last one. */
  #placeIn({ app, window_id, commands_json, ...args }: Record<string, unknown>): Seen | undefined {
    const inside = entriesOf(commands_json).map((one) => this.#placeIn(one));
    const known = refsOf(args).map((ref) => this.#placeOf.get(snapshotOf(ref)));
    const place = [...inside, ...known].findLast((one) => one !== undefined);
    if (place) return { app: place.app, window_id: place.window_id || undefined };
    if (typeof window_id === "string") return { window_id };
    return typeof app === "string" ? { app } : undefined;
  }

  #goTo(sessionId: string, at: Seen | undefined): void {
    const using = this.#using.get(sessionId);
    if (!using || !at) return;
    using.at = at;
    this.#options.onPlace?.();
  }

  #keep(id: string | undefined, app: string | undefined, window_id: string | undefined): void {
    if (id === undefined || app === undefined) return;
    this.#placeOf.delete(id);
    this.#placeOf.set(id, { app, window_id });
    if (this.#placeOf.size > MOST_KNOWN) this.#placeOf.delete(this.#placeOf.keys().next().value!);
  }

  /** Where the windows and refs of an answer are. */
  #learn(args: Record<string, unknown>, said: unknown): void {
    if (Array.isArray(said)) {
      for (const { id, app_name } of said as Window[]) this.#keep(id, app_name, id);
      return;
    }
    const { app = this.#appsOf(args)[0], window } = (said ?? {}) as Snapshot;
    this.#keep(window?.id, app, window?.id);
    const [ref] = JSON.stringify(said)?.match(/@\w+:e\d+/) ?? [];
    const asked = typeof args.window_id === "string" ? args.window_id : undefined;
    if (ref !== undefined) this.#keep(snapshotOf(ref), app, window?.id ?? asked);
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
    clearTimeout(using?.watch);
    using?.seat.hidePointer();
    this.#options.onChange(this.using);
  }
}

type Box = { x: number; y: number; width: number; height: number };
type Placed = {
  id: string;
  app_name: string;
  is_focused?: boolean;
  visible?: boolean;
  minimized?: boolean;
  bounds?: Box;
};
type Display = { id: string; bounds: Box };

/** What was found of a window, and until when it is looked at again and again. */
type Cover = { at: Seen; isCovered: boolean; until: number };

const isSame = (one: Seen, other: Seen) =>
  one.window_id !== undefined && other.window_id !== undefined
    ? one.window_id === other.window_id
    : one.app !== undefined && one.app.toLowerCase() === other.app?.toLowerCase();

const isShown = ({ visible, minimized, bounds }: Placed) => bounds && visible !== false && !minimized;

/** Of an app it is the window in front. */
function windowAt({ app, window_id }: Seen, windows: Placed[]): Placed | undefined {
  if (window_id !== undefined) return windows.find(({ id }) => id === window_id);
  const its = windows.filter(({ app_name }) => app_name.toLowerCase() === app?.toLowerCase());
  return its.find(({ is_focused }) => is_focused) ?? its.find(isShown) ?? its[0];
}

function isCovered(at: Seen, windows: Placed[]): boolean {
  const window = windowAt(at, windows);
  if (!window) return false;
  if (!isShown(window)) return true;
  const front = windows.find(({ is_focused }) => is_focused);
  if (!front?.bounds || front.id === window.id) return false;
  const { width, height } = window.bounds!;
  return overlap(front.bounds, window.bounds!) > (width * height) / 2;
}

/** The display with most of that window on it. */
function displayOf(at: Seen, windows: Placed[], displays: Display[]): string | undefined {
  const window = windowAt(at, windows.filter(isShown));
  if (!window) return undefined;
  const on = displays.map(({ id, bounds }) => ({ id, size: overlap(window.bounds!, bounds) }));
  const most = on.toSorted((a, b) => b.size - a.size)[0];
  return most && most.size > 0 ? most.id : undefined;
}

function overlap(a: Box, b: Box): number {
  const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(across, 0) * Math.max(down, 0);
}

/** What an answer says of where it is from. */
type Snapshot = { app?: string; window?: { id?: string } };
/** A ref is good for one snapshot, whose id it begins with. */
const snapshotOf = (ref: string): string => ref.slice(1).split(":")[0]!;
const refsOf = ({ ref_id, from, to, element, root }: Record<string, unknown>): string[] =>
  [ref_id, from, to, element, root].filter((ref) => typeof ref === "string");
/** What each command of a `batch` is given. */
const entriesOf = (commands_json: unknown): Record<string, unknown>[] =>
  typeof commands_json === "string"
    ? (JSON.parse(commands_json) as { args: Record<string, unknown> }[]).map(({ args }) => args)
    : [];

/** Behind what happens on another computer than the agent's. */
export const on = (at: string | undefined): string => (at === undefined ? "" : ` on ${at}`);

const NAMES: Record<ComputerPermission, string> = {
  accessibility: "Accessibility",
  screen_recording: "Screen Recording",
};
const notPermitted = (missing: ComputerPermission[], at: string | undefined) =>
  `macOS does not let Veynode do this yet: ${missing.map((name) => NAMES[name]).join(" and ")} is missing. ` +
  `Tell the person to open Settings > Computer use in Veynode${on(at)}, which shows how to allow it. Do not try other ways`;
