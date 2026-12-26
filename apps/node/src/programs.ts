import { dlopen } from "bun:ffi";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";

export const isWindows = process.platform === "win32";

/**
 * What is installed is in two parts: a program with Bun in it (scripts/runtime.ts) and what else is compiled or large,
 * which only comes again when it changes, and the code of this version, with its page and all that is a script.
 */
export const isInstalled = Bun.isStandaloneExecutable;
export const besideProgram = (...path: string[]) => join(dirname(process.execPath), ...path);
/**
 * It came as an MSIX package, as from the Microsoft Store. Windows then updates it, starts it at a login and has it in
 * the Start menu, and nothing can be written beside the program.
 */
export const isPackaged = isWindows && isInstalled && existsSync(besideProgram("AppxManifest.xml"));
/**
 * What starts a program that is not Veynode's own. From an MSIX package Bun would keep it in the package, where what it
 * writes to a new folder of AppData or to the registry is hidden from all others, and goes with Veynode: a tool that
 * `npm install -g` brings, for one. `outside.exe` (scripts/build-outside.ts) lets it out, and ends with it.
 */
export const outside = (command: string[]): string[] =>
  isPackaged && isForeign(command[0]) ? [besideProgram("outside.exe"), ...command] : command;

/** The same for what an adapter starts, which is told a path and no command: that one reads `VEYNODE_AGENT`. */
export const outsideBy = (variable: string, path: string | undefined): Record<string, string | undefined> =>
  isPackaged && isForeign(path)
    ? { [variable]: besideProgram("outside-agent.exe"), VEYNODE_AGENT: path }
    : { [variable]: path };

/** A script of npm's, a `.cmd`, is left to who knows how to start one. */
const isForeign = (path = ""): boolean =>
  isAbsolute(path) && /\.exe$/i.test(path) && !resolve(path).toLowerCase().startsWith(besideProgram().toLowerCase());

/** The build has all of the code in one folder. */
export const besideCode = (...path: string[]) => join(import.meta.dir, ...path);

/** What starts this program again. `script`: from its source. */
export function itself(script: string): string[] {
  if (!isInstalled) return [process.execPath, script];
  // As runtime.ts looks for it. Some package managers have the two far from each other.
  const finds = [besideProgram("code"), resolve(besideProgram(), "../../../code")].some(
    (folder) => existsSync(folder) && realpathSync(folder) === realpathSync(import.meta.dir),
  );
  return [process.execPath, ...(finds ? [] : ["--code", besideCode("main.js")])];
}

/** Where programs are put that a service started without a shell does not see. */
const PLACES = [
  ...[".opencode/bin", ".bun/bin", ".local/bin", ".claude/local"].map((place) => join(homedir(), place)),
  ...(isWindows
    ? // npm's, and where the installers of Codex and Antigravity put theirs.
      [
        [process.env.APPDATA, "npm"],
        [process.env.LOCALAPPDATA, "Programs/OpenAI/Codex/bin"],
        [process.env.LOCALAPPDATA, "agy/bin"],
      ].flatMap(([base, place]) => (base ? [join(base, place!)] : []))
    : ["/opt/homebrew/bin", "/usr/local/bin"]),
];

/** What a program started here has as its `PATH`. */
const searchPath = () => [process.env.PATH, ...PLACES].filter(Boolean).join(delimiter);

/** This environment with that path. Windows may call it `Path`, and a program that is given both takes either. */
export const withSearchPath = (env: Record<string, string | undefined>): Record<string, string | undefined> => ({
  ...Object.fromEntries(Object.entries(env).filter(([name]) => !isWindows || name.toUpperCase() !== "PATH")),
  PATH: searchPath(),
});

/**
 * A path as Veynode writes it: from the root on, and with `/` on Windows too, which takes both. So a page and Git, which
 * know no other, need not ask which computer it is of.
 */
export const plainPath = (path: string, windows = isWindows): string => (windows ? path.replaceAll("\\", "/") : path);

/** Of Windows itself: Git brings others of the same name, which know no `C:`. */
export const ofWindows = (name: string) => join(process.env.SystemRoot ?? "C:\\Windows", "System32", name);

/**
 * Lets only the person, and Windows itself, into this folder and what is in it, now and later. Windows does not
 * go by the `mode` of a file: a new one is open to all that its folder is open to, and some programs open the person's
 * whole folder to accounts of their own. By numbers, as the names are in the language of the computer.
 */
export function keepPrivate(folder: string): void {
  if (!isWindows) return;
  const run = (name: string, ...args: string[]) =>
    Bun.spawnSync([ofWindows(name), ...args], { stdin: "ignore", stdout: "pipe", stderr: "ignore", windowsHide: true });
  const person = /S-1-[\d-]+(?="\s*$)/.exec(run("whoami.exe", "/user", "/fo", "csv", "/nh").stdout.toString())?.[0];
  if (!person) return console.warn(`${folder} stays as open as it is: Windows does not say who this is`);
  // First without what was allowed for this folder alone, which the second would leave, and for what is in it: a file
  // there may be closed to the person too.
  run("icacls.exe", folder, "/reset", "/T", "/C", "/Q");
  const all = [person, "S-1-5-18"].map((who) => `*${who}:(OI)(CI)F`);
  const { success } = run("icacls.exe", folder, "/inheritance:r", "/grant:r", ...all);
  if (!success) console.warn(`${folder} stays as open as it is: Windows does not let that be changed`);
}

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

/** What starts it in a terminal, as the terminals of the system do. */
export function shellCommand(): string[] {
  if (!isWindows) return [shell(), "-l"];
  const program = find("pwsh") ?? find("powershell");
  return program ? [program, "-NoLogo"] : [process.env.ComSpec ?? ofWindows("cmd.exe")];
}

/** A word for a shell, which on Windows is PowerShell. */
export const quoted = (word: string, windows = isWindows): string =>
  /^[\w./@:+-]+$/.test(word) ? word : `'${word.replaceAll("'", windows ? "''" : "'\\''")}'`;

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
 * For `detached`: it leads a group of its own, so that what it started can be ended with it. Windows has no groups, and
 * there it would be without a console: each program that it starts would open a window.
 */
export const OWN_GROUP = !isWindows;

/** Until it is known how a program ended, after all it had to say. */
const SAID_MS = 1000;

/** How a program ended, asked once its output has. Undefined when Bun has missed that: see `ended`. */
export async function codeOf(child: Pick<Bun.Subprocess, "exited">): Promise<number | undefined> {
  let timer: Timer | undefined;
  const missed = new Promise<undefined>((resolve) => (timer = setTimeout(() => resolve(undefined), SAID_MS)));
  return await Promise.race([child.exited, missed]).finally(() => clearTimeout(timer));
}

/**
 * What a program prints when it is asked something, and how it ends. Undefined when it cannot be started, or has not
 * answered after `ms`: then it is ended. `out`: without its errors. `alone`: what it started and left behind is ended too.
 */
export async function answerOf(
  command: string[],
  env: Record<string, string | undefined>,
  ms = 10_000,
  { alone, input, ...how }: { cwd?: string; argv0?: string; alone?: boolean; input?: string } = {},
): Promise<{ text: string; out: string; code: number | undefined } | undefined> {
  let timer: Timer | undefined;
  try {
    const options = { cwd: homedir(), ...how, env, detached: OWN_GROUP, windowsHide: true } as const;
    const child = Bun.spawn(outside(command), {
      ...options,
      stdin: input === undefined ? "ignore" : Buffer.from(input),
      stdout: "pipe",
      stderr: "pipe",
    });
    // At once: it may hold the output open.
    if (alone) void child.exited.then(() => endGroup(child));
    const answer = Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
    // Not only its own end: one it started may hold the output open.
    const late = new Promise<undefined>((resolve) => (timer = setTimeout(() => resolve(undefined), ms)));
    const said = await Promise.race([answer, late]);
    if (!said) return void endGroup(child);
    return { text: said[0] + said[1], out: said[0], code: await codeOf(child) };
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
export function ended(child: Pick<Bun.Subprocess, "exited" | "kill" | "pid">, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const late = setTimeout(() => {
      // What npm installs is a `cmd` there, and the program itself would stay.
      if (isWindows) endTree(child.pid);
      else child.kill("SIGKILL");
      setTimeout(resolve, KILLED_MS);
    }, ms);
    void child.exited.then(() => {
      clearTimeout(late);
      resolve();
    });
  });
}

/**
 * Windows lets a program that leads a group of its own, and all it starts, hear nothing of Ctrl+C. This takes that back,
 * for the shells in the terminals.
 */
export function hearCtrlC(): void {
  if (!isWindows) return;
  const { symbols, close } = dlopen(ofWindows("kernel32.dll"), {
    SetConsoleCtrlHandler: { args: ["ptr", "bool"], returns: "bool" },
  });
  symbols.SetConsoleCtrlHandler(null, false);
  close();
}

/** Ends a program and all it started. Windows knows who started whom, for as long as that one runs. */
export function endTree(pid: number): void {
  Bun.spawnSync([ofWindows("taskkill.exe"), "/PID", String(pid), "/T", "/F"], {
    stdio: ["ignore", "ignore", "ignore"],
    // The processes that keep the agents and the terminals have no console, and Windows would open one for it.
    windowsHide: true,
  });
}

/**
 * Tells a program that listens on its input to end. Windows cannot tell it that, only kill it, and then what it has
 * locked stays so: there it hears that nothing more comes.
 */
export function endProgram(child: Bun.Subprocess<"pipe", "pipe", "pipe">): void {
  if (isWindows) void child.stdin.end();
  else child.kill();
}

export function endGroup(child: Bun.Subprocess): void {
  if (isWindows) {
    endTree(child.pid);
    return child.kill("SIGKILL");
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    // It is over already.
    child.kill("SIGKILL");
  }
}
