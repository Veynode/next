import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

import { version } from "../../package.json";
import { endGroup, isWindows, ofWindows, quoted, shell } from "../programs";
import { type Running, runningNode } from "../store/link-key";
import { endService, hasService, startAtLogin, startService, startUnseen } from "./service";

/** The one Veynode that a command is about. */
export type Here = {
  port: number;
  /** Of its page. */
  origin: string;
  /** What the page has to know: see store/link-key.ts. */
  key: string;
  /** Veynode's folder, and in it the one with this node's data. */
  root: string;
  home: string;
  /** Until now there was none. */
  isFirst: boolean;
  /** It is in the usual folder. There is one service for each account on the computer, and it is for that one. */
  isUsual: boolean;
  /** What starts this program. */
  program: string[];
};

/** On Windows the virus scanner reads all of a new program first. */
const START_MS = isWindows ? 90_000 : 30_000;
/** It ends the agents and what they started, which may take a moment. */
const STOP_MS = 25_000;
const LOOK_MS = 100;
const SHELL_MS = 10_000;
/** Of the log, when it did not start. */
const LAST_LINES = 15;
const MOST_LOG_BYTES = 5_000_000;
const KEPT_LOG_BYTES = 1_000_000;

export const logOf = (home: string) => join(home, "veynode.log");
export const find = ({ port, origin, key }: Here) => runningNode(port, origin, key);
/** What is behind the `#` goes to no server. */
export const pageOf = ({ origin, key }: Pick<Here, "origin" | "key">) =>
  key === "" ? origin : `${origin}/#key=${key}`;
export const startsByItself = ({ isUsual }: Pick<Here, "isUsual">) => isUsual && hasService();

/**
 * Shows a page in the person's browser, where somebody sits at this computer. False: they have to open it themselves.
 * Not on Linux: there the browser keeps the address among its arguments, which every account on the computer can read,
 * and one in a sandbox does not get at a file here that would lead to it.
 */
export const show = (page: string): boolean =>
  !process.env.SSH_CONNECTION &&
  (process.platform === "darwin"
    ? Bun.spawnSync(["open", page]).success
    : isWindows && Bun.spawnSync([ofWindows("rundll32.exe"), "url.dll,FileProtocolHandler", page]).success);

export const isTaken = (port: number, host = "127.0.0.1") =>
  new Promise<boolean>((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(true));
    server.listen(port, host, () => server.close(() => resolve(false)));
  });

export const portIsTaken = (here: Pick<Here, "port" | "isUsual">) =>
  `Port ${here.port} is taken: by another program, by Veynode of another account, or by one that hangs (${
    startsByItself(here) ? "vn restart" : "end that process yourself"
  })`;

/** Says so. */
export const notRunning = async (here: Here) =>
  (await isTaken(here.port)) ? `Veynode does not answer. ${portIsTaken(here)}` : "Veynode does not run";

/** After an update the one before runs on. */
export const older = ({ version: its, pid }: Running) =>
  its === version
    ? ""
    : `\nThis is ${version}, which starts with: ${pid === undefined ? "Ctrl+C where that one runs, and then vn" : "vn restart"}`;

/** Starts Veynode as `begin` does, and says how it went. */
export async function start(here: Here): Promise<string> {
  return startWords(here, await begin(here));
}

export const startWords = (here: Here, { running, note }: Begun): string =>
  running
    ? `Veynode ${running.version} runs already: ${pageOf(here)}${older(running)}`
    : `Veynode runs: ${pageOf(here)}\nYou can close this terminal. vn stop ends it${note === undefined ? "" : `\n${note}`}`;

/** `running`: it did so before. `note`: what the person has to know of how it starts later. */
export type Begun = { running?: Running; note?: string | undefined };

/** Starts Veynode so that it goes on without this terminal, unless it runs already. */
export async function begin(here: Here): Promise<Begun> {
  const running = await find(here);
  if (running) return { running };
  if (await isTaken(here.port)) throw new Error(portIsTaken(here));
  const log = logOf(here.home);
  mkdirSync(here.home, { recursive: true, mode: 0o700 });
  // Made here, so that no other account can read it.
  const output = openSync(log, "a", 0o600);
  const { size } = statSync(log);
  let isService = here.isUsual;
  let note: string | undefined;
  let child: Bun.Subprocess | undefined;
  if (isWindows && isService) {
    // Windows starts it at the next login, and this now.
    isService = false;
    note = await startAtLogin([...here.program, "keep"]).then(
      () => undefined,
      (error: Error) => `It may not start by itself later: ${error.message}`,
    );
  }
  if (isService)
    note = await startService([...here.program, "run"], log).catch((error: Error) => {
      isService = false;
      return `It may not start by itself later: ${error.message}`;
    });
  let hasEnded = () => false;
  if (isWindows) {
    const its = await startUnseen([...here.program, "keep"]);
    hasEnded = () => !isAlive(its);
  } else if (!isService) {
    const started = Bun.spawn([...here.program, "run"], {
      cwd: homedir(),
      stdio: ["ignore", output, output],
      // The end of this terminal is not its own.
      detached: true,
    });
    child = started;
    hasEnded = () => started.exitCode !== null;
    child.unref();
  }
  closeSync(output);
  for (const until = Date.now() + START_MS; !(await find(here)); await Bun.sleep(LOOK_MS)) {
    if (Date.now() < until && !hasEnded()) continue;
    // Else the system would try again and again.
    if (!child) await endService();
    else child.kill("SIGKILL");
    const all = readFileSync(log);
    // It may have been cut meanwhile.
    const written = all.subarray(all.length < size ? 0 : size).toString();
    const said = written.trim().split("\n").slice(-LAST_LINES).join("\n");
    throw new Error(`Veynode does not start. The end of ${log}:\n${said}`);
  }
  return { note };
}

/** Ends it, and leaves its terminals. `again`: it starts again at once, so it leaves its agents that are at work too. */
export async function stop(here: Here, { pid, version: its }: Running, again = false): Promise<void> {
  const { port, origin, key } = here;
  if (pid === undefined) throw new Error(`Veynode ${its} runs in a terminal of yours. End it there, with Ctrl+C`);
  const ask = async () => {
    const tell = async (query: string) => {
      const headers = { origin, authorization: `Bearer ${key}` };
      const at = `http://127.0.0.1:${port}/link?${query}${again ? "&again" : ""}`;
      return (await fetch(at, { method: "POST", headers }).catch(() => undefined))?.ok === true;
    };
    // Versions up to 0.2.0-beta.27 look for it in the address only.
    return (await tell("")) || (await tell(`key=${key}`));
  };
  // On Windows one that does not take it is killed below.
  if (!((isWindows || again) && (await ask())) && !isWindows) process.kill(pid, "SIGTERM");
  for (const until = Date.now() + STOP_MS; isAlive(pid); await Bun.sleep(LOOK_MS)) {
    if (Date.now() < until) continue;
    // Else the system would start it again.
    await endService();
    if (isAlive(pid)) process.kill(pid, "SIGKILL");
  }
}

/** Ends the one that runs here. False: there is none. `again`: see `stop`. */
export async function end(here: Here, again = false): Promise<boolean> {
  const running = await find(here);
  if (running) await stop(here, running, again);
  if (running || !startsByItself(here)) return running !== undefined;
  const isThere = await isTaken(here.port);
  // It hangs, still starts, or fails again and again. The system knows it, and does not wait for it for ever.
  await endService();
  if (!isThere) return false;
  for (const until = Date.now() + STOP_MS; Date.now() < until; await Bun.sleep(LOOK_MS))
    if (!(await isTaken(here.port))) return true;
  return false;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    // In a container there may be nobody who takes note of its end. It then stays in the list, as a zombie.
    return process.platform !== "linux" || !/\) Z [^)]*$/.test(readFileSync(`/proc/${pid}/stat`, "utf8"));
  } catch {
    return false;
  }
}

/** Leaves the last lines of a log that got long. Whoever opened it did so to append, so what comes goes behind them. */
export function cutLog(log: string, most = MOST_LOG_BYTES, kept = KEPT_LOG_BYTES): void {
  if (!existsSync(log) || statSync(log).size <= most) return;
  const end = readFileSync(log).subarray(-kept);
  writeFileSync(log, end.subarray(end.indexOf("\n") + 1));
}

/**
 * Nobody sees when something is written to the log, so it says that itself. On Windows it also writes it there: what goes
 * to a console that nobody sees goes nowhere else.
 */
export function sayWhen(log: string): void {
  for (const kind of ["log", "warn", "error"] as const) {
    const write = isWindows
      ? (...said: unknown[]) => appendFileSync(log, `${said.map(textOf).join(" ")}\n`)
      : console[kind];
    console[kind] = (...said: unknown[]) => write(new Date().toISOString(), ...said);
  }
}

const textOf = (said: unknown) => (typeof said === "string" ? said : Bun.inspect(said));

/**
 * What the person's shell sets when they open a terminal: a service is started without any of it, and the agents need
 * their `PATH`, keys and proxies. `program`: this one, which then prints what it was given. Windows keeps all of it for
 * the person, and gives it to every program.
 */
export async function shellEnvironment(program: string[]): Promise<Record<string, string>> {
  if (isWindows) return {};
  const mark = crypto.randomUUID();
  const command = [...program, "environment", mark].map((word) => quoted(word)).join(" ");
  const text = await between(mark, [shell(), "-i", "-l", "-c", command]);
  if (text === undefined) {
    console.warn(
      "Your shell does not say what it sets: agents here go without the PATH, keys and proxies of a terminal",
    );
    return {};
  }
  const environment = JSON.parse(text) as Record<string, string>;
  // Of that shell itself.
  for (const name of ["PWD", "OLDPWD", "SHLVL", "_"]) delete environment[name];
  return environment;
}

/** What a program prints between two marks. It may end later, or something that it started may go on printing. */
async function between(mark: string, command: string[]): Promise<string | undefined> {
  const child = Bun.spawn(command, { cwd: homedir(), detached: true, stdio: ["ignore", "pipe", "ignore"] });
  const read = async () => {
    let said = "";
    for await (const part of child.stdout.pipeThrough(new TextDecoderStream())) {
      said += part;
      const [, text, after] = said.split(mark);
      if (after !== undefined) return text;
    }
    return undefined;
  };
  let timer: Timer | undefined;
  const late = new Promise<undefined>((resolve) => (timer = setTimeout(() => resolve(undefined), SHELL_MS)));
  const text = await Promise.race([read(), late]);
  clearTimeout(timer);
  if (text === undefined) endGroup(child);
  return text;
}
