import type { ByHand, Interrupted, Update } from "@veynode/protocol";

const LOOK_MS = 15_000;
/** Not at once: a computer that has just started has other things to do. */
const FIRST_CHECK_MS = 60_000;
const CHECK_MS = 4 * 3600_000;
/** After one that failed. */
const AGAIN_MS = 3600_000;
/** Nobody and no agent has used it for this long. */
const QUIET_MS = 10 * 60_000;

/** What gets a newer version, and puts it in the place of this one. */
export type Updater = {
  version: string;
  /** It can only say that there is one. */
  byHand?: ByHand | undefined;
  /** A version that did not start, so that this one was put back. */
  refused?: { version: string; why: string } | undefined;
  /** The terminals, and what runs in them, end with this program: elsewhere they go on. */
  endsAll?: true;
  /** The newest there is, if it is newer than this one. */
  newest(): Promise<string | undefined>;
  /** Has it here when it is done, and has tried whether it runs. */
  get(version: string, onShare: (share: number) => void): Promise<void>;
  /** Ends this program and starts that version. It only comes back when that failed. */
  change(version: string): Promise<void>;
};

type Options = {
  updater: Updater;
  /** Whether the person lets it change by itself. */
  isAutomatic: () => boolean;
  interrupted: () => Interrupted;
  /** Something else that should not end now, but that the person knows of when they ask for the update. */
  isInUse: () => boolean;
  /** What this kind of update ends too, and others leave alone: see main/store-updates.ts. */
  endsToo?: (() => Promise<Interrupted>) | undefined;
  tell: (update: Update) => void;
};

/**
 * Keeps this computer at the newest version: looks for it, gets it beforehand, and changes to it when nobody uses this
 * one, or when the person says so.
 */
export class Updates {
  readonly #options: Options;
  #now: Update;
  #timer: Timer | undefined;
  #checkAt = Date.now() + FIRST_CHECK_MS;
  #againAt = 0;
  /** Since then nobody has used it. */
  #quietSince = Date.now();
  #lookedAt = Date.now();
  #checking: Promise<void> | undefined;
  /** The person waits for it: it changes as soon as it is here. `anyway`: also when that breaks into a chat. */
  #wanted: { anyway: boolean } | undefined;

  constructor(options: Options) {
    this.#options = options;
    const { version, byHand } = options.updater;
    this.#now = { version, byHand, stage: "found" };
    this.#timer = setInterval(() => this.#look(), LOOK_MS).unref();
  }

  get now(): Update {
    return this.#now;
  }

  /** The person has done something here. */
  used(at = Date.now()): void {
    this.#quietSince = Math.max(this.#quietSince, at);
  }

  /** It fails when nobody can be asked. */
  check(): Promise<void> {
    this.#checking ??= this.#check().finally(() => (this.#checking = undefined));
    return this.#checking;
  }

  /** Changes to the newer version now, or answers with the chats that this would break into. */
  async change(anyway: boolean): Promise<Interrupted> {
    // Else the person would hear that there is none because nobody has looked yet.
    if (this.#now.next === undefined)
      await this.check().catch((error: Error) => {
        throw new Error(`Nobody could be asked for a newer version: ${error.message}`);
      });
    const { next, byHand } = this.#now;
    if (next === undefined) throw new Error("There is no newer version");
    if (byHand) throw new Error("This computer cannot update itself");
    if (this.#now.stage === "starting") return [];
    const interrupted = anyway ? [] : await this.#broken();
    if (interrupted.length > 0) return interrupted;
    // It may have gone on meanwhile.
    const { stage } = this.#now;
    this.#wanted = { anyway };
    this.#tell({ failed: undefined });
    if (stage === "ready") this.#begin(next);
    else if (stage === "found") this.#get(next);
    return [];
  }

  stop(): void {
    clearInterval(this.#timer);
  }

  #tell(change: Partial<Update>): void {
    this.#now = { ...this.#now, ...change };
    this.#options.tell(this.#now);
  }

  #look(): void {
    const now = Date.now();
    const { isAutomatic, interrupted, isInUse } = this.#options;
    // It was asleep, and somebody may just have woken it.
    const wasAsleep = now - this.#lookedAt > 4 * LOOK_MS;
    this.#lookedAt = now;
    if (wasAsleep || isInUse() || interrupted().length > 0) this.#quietSince = now;
    if (now >= this.#checkAt) void this.check().catch(() => {});
    const { next, stage, byHand, failed } = this.#now;
    if (next === undefined || byHand || !isAutomatic() || failed?.isBack) return;
    if (stage === "found" && now >= this.#againAt) this.#get(next);
    else if (stage === "ready" && now >= this.#againAt && now - this.#quietSince >= QUIET_MS)
      void this.#beginAlone(next);
  }

  /** Nobody uses it, as far as is known without asking. */
  async #beginAlone(version: string): Promise<void> {
    if ((await this.#broken()).length > 0) this.#quietSince = Date.now();
    else if (this.#now.stage === "ready" && Date.now() - this.#quietSince >= QUIET_MS) this.#begin(version);
  }

  /** What an update would break into now. */
  async #broken(): Promise<Interrupted> {
    const { interrupted, endsToo } = this.#options;
    return [...interrupted(), ...((await endsToo?.()) ?? [])];
  }

  async #check(): Promise<void> {
    const { updater } = this.#options;
    this.#checkAt = Date.now() + AGAIN_MS;
    const next = await updater.newest();
    this.#checkAt = Date.now() + CHECK_MS;
    // What is on its way is done first.
    if (next === this.#now.next || !["found", "ready"].includes(this.#now.stage)) return;
    const { refused } = updater;
    const failed = refused?.version === next && refused ? { why: refused.why, isBack: true } : undefined;
    this.#againAt = 0;
    this.#tell({ next, stage: "found", failed, byHand: updater.byHand });
  }

  #get(version: string): void {
    this.#tell({ stage: "coming", share: 0, failed: undefined });
    let told = 0;
    const onShare = (share: number) => {
      if (share - told < 0.02) return;
      told = share;
      this.#tell({ share });
    };
    this.#options.updater.get(version, onShare).then(
      async () => {
        this.#tell({ stage: "ready", share: undefined });
        const wanted = this.#wanted;
        this.#wanted = undefined;
        if (wanted && (wanted.anyway || (await this.#broken()).length === 0) && this.#now.stage === "ready")
          this.#begin(version);
      },
      (error: unknown) => this.#failed(error, "found"),
    );
  }

  #begin(version: string): void {
    this.#wanted = undefined;
    this.#tell({ stage: "starting" });
    this.#options.updater.change(version).catch((error: unknown) => this.#failed(error, "ready"));
  }

  #failed(error: unknown, stage: Update["stage"]): void {
    console.warn(`Veynode ${this.#now.next} could not be installed:`, error);
    this.#wanted = undefined;
    this.#againAt = Date.now() + AGAIN_MS;
    const why = error instanceof Error ? error.message : String(error);
    this.#tell({ stage, share: undefined, failed: { why, isBack: false } });
  }
}
