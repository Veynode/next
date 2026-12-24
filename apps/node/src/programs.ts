import { dlopen } from "bun:ffi";
import { existsSync, readFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { delimiter, join } from "node:path";

/** Where programs are put that a service started without a shell does not see. */
const PLACES = [".opencode/bin", ".bun/bin", ".local/bin", ".claude/local"].map((place) => join(homedir(), place));

/** What a program started here has as its `PATH`. */
export const searchPath = () =>
  [process.env.PATH, ...PLACES, "/opt/homebrew/bin", "/usr/local/bin"].filter(Boolean).join(delimiter);

/** A program the person installed. */
export const find = (name: string) => Bun.which(name, { PATH: searchPath() });

/** The person's shell. Bun takes it from the environment only, and says "unknown" when a service has none there. */
export function shell(): string {
  if (process.env.SHELL) return process.env.SHELL;
  const { uid } = userInfo();
  const users = existsSync("/etc/passwd") ? readFileSync("/etc/passwd", "utf8").split("\n") : [];
  const own = users.map((line) => line.split(":")).find((fields) => fields[2] === String(uid))?.[6];
  return [own, "/bin/zsh", "/bin/bash"].find((file) => file && existsSync(file)) ?? "/bin/sh";
}

/** What the person allows for a program: of an app the app, not the program in it. */
export const toAllow = (program: string): string => /^.*?\.app(?=\/)/.exec(program)?.[0] ?? program;

/**
 * The program macOS asks its permissions for when this one, or one it starts, needs them: the app it was started from,
 * such as a terminal, or itself. Undefined where that cannot be known. macOS has no public way to ask.
 */
export async function responsibleProgram(): Promise<string | undefined> {
  if (process.platform !== "darwin") return undefined;
  try {
    const { symbols, close } = dlopen("/usr/lib/libSystem.B.dylib", {
      responsibility_get_pid_responsible_for_pid: { args: ["i32"], returns: "i32" },
    });
    const pid = symbols.responsibility_get_pid_responsible_for_pid(process.pid);
    close();
    const said = pid > 0 ? await answerOf(["/bin/ps", "-o", "comm=", "-p", String(pid)], process.env) : undefined;
    const path = said?.text.trim();
    return path ? toAllow(path) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * What a program prints when it is asked something, and how it ends. Undefined when it cannot be started, or has not
 * answered after `ms`: then it is ended. `alone`: what it started and left behind is ended too.
 */
export async function answerOf(
  command: string[],
  env: Record<string, string | undefined>,
  ms = 10_000,
  { alone, ...how }: { cwd?: string; argv0?: string; alone?: boolean } = {},
): Promise<{ text: string; code: number } | undefined> {
  let timer: Timer | undefined;
  try {
    // `detached`: it leads a group of its own, so that what it started can be ended with it.
    const options = { cwd: homedir(), ...how, env, detached: true } as const;
    const child = Bun.spawn(command, { ...options, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
    // At once: it may hold the output open.
    if (alone) void child.exited.then(() => endGroup(child));
    const answer = Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    // Not only its own end: one it started may hold the output open.
    const late = new Promise<undefined>((resolve) => (timer = setTimeout(() => resolve(undefined), ms)));
    const said = await Promise.race([answer, late]);
    if (!said) endGroup(child);
    return said && { text: said[0] + said[1], code: said[2] };
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** From being killed to being gone. */
const KILLED_MS = 500;

/**
 * Resolves when a program that was told to end has ended. After `ms` it is killed, and then nobody waits much longer:
 * on a Mac with much to do Bun can miss that a program has ended, and `exited` never resolves.
 */
export function ended(child: Pick<Bun.Subprocess, "exited" | "kill">, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const late = setTimeout(() => {
      child.kill("SIGKILL");
      setTimeout(resolve, KILLED_MS);
    }, ms);
    void child.exited.then(() => {
      clearTimeout(late);
      resolve();
    });
  });
}

export function endGroup(child: Bun.Subprocess): void {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    // Windows has no groups.
    child.kill("SIGKILL");
  }
}
