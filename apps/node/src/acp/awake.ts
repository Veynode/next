import { dlopen } from "bun:ffi";

import { find, isWindows, ofWindows } from "../programs";

/** Keeps the computer from falling asleep by itself, until it is called back. */
export type Hold = () => () => void;

/** Who is told on the phone that an agent waits for them can still come to it so long after. */
const WAITS_MS = 30 * 60_000;

/** Holds sleep off while an agent is at work in any session, or waits for the person for a while: one hold for all. */
export class Awake {
  readonly #atWork = new Set<string>();
  #letGo: (() => void) | undefined;

  /** Those that wait for the person, each until its time is over. */
  readonly #waiting = new Map<string, Timer | undefined>();

  /** `isHeard`: whether the person is told of what waits, wherever they are. If not, nobody comes, and it may sleep. */
  constructor(
    private readonly hold: Hold,
    private readonly isHeard: () => boolean = () => false,
  ) {}

  /** Whether the agent of a session is at work now, and whether something there waits for the person. */
  set(sessionId: string, atWork: boolean, waits = false): void {
    if (atWork) this.#atWork.add(sessionId);
    else this.#atWork.delete(sessionId);
    if (!waits) {
      clearTimeout(this.#waiting.get(sessionId));
      this.#waiting.delete(sessionId);
    } else if (!this.#waiting.has(sessionId)) {
      const end = () => {
        this.#waiting.set(sessionId, undefined);
        this.#settle();
      };
      this.#waiting.set(sessionId, this.isHeard() ? setTimeout(end, WAITS_MS).unref() : undefined);
    }
    this.#settle();
  }

  #settle(): void {
    const waits = [...this.#waiting.values()].some((timer) => timer !== undefined);
    if (this.#atWork.size > 0 || waits) return void (this.#letGo ??= this.hold());
    this.#letGo?.();
    this.#letGo = undefined;
  }
}

/** Programs of the system that hold it off as long as this process runs, however it ends. */
function command(): string[] | undefined {
  // Only the sleep of a computer nobody uses: the display still turns off.
  if (process.platform === "darwin") return ["/usr/bin/caffeinate", "-i", "-w", String(process.pid)];
  const inhibit = process.platform === "linux" ? find("systemd-inhibit") : null;
  if (!inhibit) return undefined;
  const why = ["--what=idle", "--who=Veynode", "--why=An agent is at work"];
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

/** The system's own way. Without one the computer sleeps when it likes, as it would without Veynode. */
export const holdOffSleep: Hold = () => {
  try {
    if (isWindows) return holdOffWindows();
    const program = command();
    if (!program) return () => {};
    const holding = Bun.spawn(program, { stdio: ["ignore", "ignore", "ignore"] });
    // It does not keep the node running either.
    holding.unref();
    return () => holding.kill();
  } catch {
    return () => {};
  }
};
