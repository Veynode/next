import { find } from "../programs";

/** Keeps the computer from falling asleep by itself, until it is called back. */
export type Hold = () => () => void;

/** Holds sleep off while an agent is at work in any session: one hold for all of them. */
export class Awake {
  readonly #atWork = new Set<string>();
  #letGo: (() => void) | undefined;

  constructor(private readonly hold: Hold) {}

  /** Whether the agent of a session is at work now. */
  set(sessionId: string, atWork: boolean): void {
    if (atWork) this.#atWork.add(sessionId);
    else this.#atWork.delete(sessionId);
    if (this.#atWork.size > 0) return void (this.#letGo ??= this.hold());
    this.#letGo?.();
    this.#letGo = undefined;
  }
}

/** Programs of the system that hold it off as long as this process runs, however it ends. Windows has none. */
function command(): string[] | undefined {
  // Only the sleep of a computer nobody uses: the display still turns off.
  if (process.platform === "darwin") return ["/usr/bin/caffeinate", "-i", "-w", String(process.pid)];
  const inhibit = process.platform === "linux" ? find("systemd-inhibit") : null;
  if (!inhibit) return undefined;
  const why = ["--what=idle", "--who=Veynode", "--why=An agent is at work"];
  return [inhibit, ...why, "tail", `--pid=${process.pid}`, "-f", "/dev/null"];
}

/** The system's own way. Without one the computer sleeps when it likes, as it would without Veynode. */
export const holdOffSleep: Hold = () => {
  const program = command();
  if (!program) return () => {};
  try {
    const holding = Bun.spawn(program, { stdio: ["ignore", "ignore", "ignore"] });
    // It does not keep the node running either.
    holding.unref();
    return () => holding.kill();
  } catch {
    return () => {};
  }
};
