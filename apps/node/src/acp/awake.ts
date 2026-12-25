import { dlopen } from "bun:ffi";
import type { PreventSleep } from "@veynode/protocol";
import { existsSync } from "node:fs";

import { find, isWindows, ofWindows } from "../programs";

/** Keeps the computer from falling asleep by itself, until it is called back. */
export type Hold = () => () => void;

/** Who is told on the phone that an agent waits for them can still come to it so long after. */
const WAITS_MS = 30 * 60_000;

/** Holds sleep off for as much as the person chose, in `config.preventSleep`: one hold for all sessions. */
export class Awake {
  readonly #atWork = new Set<string>();
  /** Those that do something before long, by themselves. */
  readonly #soon = new Set<string>();
  #letGo: (() => void) | undefined;

  /** Those that wait for the person, each until its time is over. */
  readonly #waiting = new Map<string, Timer | undefined>();

  /**
   * `chosen`: when to hold it off. `isHeard`: whether the person is told of what waits, wherever they are. If not,
   * nobody comes, and it may sleep.
   */
  constructor(
    private readonly hold: Hold,
    private readonly chosen: () => PreventSleep,
    private readonly isHeard: () => boolean = () => false,
  ) {}

  /** Whether the agent of a session is at work now, something there waits for the person, and something is due soon. */
  set(sessionId: string, atWork: boolean, waits = false, isSoon = false): void {
    if (atWork) this.#atWork.add(sessionId);
    else this.#atWork.delete(sessionId);
    if (isSoon) this.#soon.add(sessionId);
    else this.#soon.delete(sessionId);
    if (!waits) {
      clearTimeout(this.#waiting.get(sessionId));
      this.#waiting.delete(sessionId);
    } else if (!this.#waiting.has(sessionId)) {
      const end = () => {
        this.#waiting.set(sessionId, undefined);
        this.settle();
      };
      this.#waiting.set(sessionId, this.isHeard() ? setTimeout(end, WAITS_MS).unref() : undefined);
    }
    this.settle();
  }

  #isNeeded(): boolean {
    const chosen = this.chosen();
    if (chosen === "never" || chosen === "always") return chosen === "always";
    if (this.#atWork.size > 0) return true;
    const waits = this.#soon.size > 0 || [...this.#waiting.values()].some((timer) => timer !== undefined);
    return chosen === "waiting" && waits;
  }

  /** As it has to be now. Also to be called at the start, and when the person has chosen something else. */
  settle(): void {
    if (this.#isNeeded()) return void (this.#letGo ??= this.hold());
    this.#letGo?.();
    this.#letGo = undefined;
  }
}

/** Programs of the system that hold it off as long as this process runs, however it ends. */
function command(): string[] | undefined {
  // Only the sleep of a computer nobody uses: the display still turns off.
  if (process.platform === "darwin") return ["/usr/bin/caffeinate", "-i", "-w", String(process.pid)];
  // In a container the program may be there, but not the systemd that it asks.
  const inhibit = existsSync("/run/systemd/system") ? find("systemd-inhibit") : null;
  if (!inhibit) return undefined;
  const why = ["--what=idle", "--who=Veynode", "--why=For its agents, and to be reached"];
  return [inhibit, ...why, "tail", `--pid=${process.pid}`, "-f", "/dev/null"];
}

/** Of `SetThreadExecutionState`: what is said stays so, and it is that the computer is needed. The display still turns off. */
const CONTINUOUS = 0x80000000;
const SYSTEM_REQUIRED = 0x1;

/** Windows holds it off for the thread that says so, until that takes it back or ends. */
function holdOffWindows(): () => void {
  const { symbols, close } = dlopen(ofWindows("kernel32.dll"), {
    SetThreadExecutionState: { args: ["u32"], returns: "u32" },
  });
  symbols.SetThreadExecutionState((CONTINUOUS | SYSTEM_REQUIRED) >>> 0);
  return () => {
    symbols.SetThreadExecutionState(CONTINUOUS);
    close();
  };
}

/** Whether the system has a way. Without one the computer sleeps when it likes, as it would without Veynode. */
export const canHoldOffSleep = (): boolean => isWindows || command() !== undefined;

/** One that ends sooner than this after its start is started again only this much after that: it may always fail. */
const AGAIN_MS = 60_000;

/** Runs a program until it is called back. One that ends before, as somebody can end it, is started again. */
export function keepRunning(start: () => Pick<Bun.Subprocess, "exited" | "kill">): () => void {
  let isOver = false;
  let running: ReturnType<typeof start> | undefined;
  let again: Timer | undefined;
  const run = () => {
    const startedAt = Date.now();
    try {
      running = start();
    } catch {
      return;
    }
    void running.exited.then(() => {
      if (isOver) return;
      // At once if it can be: a computer that nobody uses may fall asleep in between.
      if (Date.now() - startedAt >= AGAIN_MS) run();
      else again = setTimeout(run, AGAIN_MS).unref();
    });
  };
  run();
  return () => {
    isOver = true;
    clearTimeout(again);
    running?.kill();
  };
}

export const holdOffSleep: Hold = () => {
  try {
    if (isWindows) return holdOffWindows();
  } catch {
    return () => {};
  }
  const program = command();
  if (!program) return () => {};
  return keepRunning(() => {
    const holding = Bun.spawn(program, { stdio: ["ignore", "ignore", "ignore"] });
    // It does not keep the node running either.
    holding.unref();
    return holding;
  });
};
