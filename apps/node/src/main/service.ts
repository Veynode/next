import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, isAbsolute, join } from "node:path";

import { hasDesktop } from "../bench/displays";
import { answerOf, isPackaged, isWindows, ofWindows } from "../programs";

/** Not the names of the Veynode before this one, which may be installed beside it. */
const LABEL = "com.veynode.vn";
const UNIT = "vn.service";
const isMac = process.platform === "darwin";
/** launchd takes a moment to forget the one before. */
const TRY_MS = 250;
const TRIES = 40;
/** By which a program finds the desktop of a Linux computer. */
const DESKTOP = ["DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY"];
/** The link that install.sh makes, and the one to a folder that install.ps1 makes. */
const PROGRAMS = join(homedir(), ".veynode", "program");
export const LINK = isWindows ? join(PROGRAMS, "current", "vn.exe") : join(homedir(), ".local/bin/vn");
/** What Windows starts when the person logs in, without a right that only an administrator has. */
const RUN = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`;
const RUN_NAME = "Veynode";

type Service = { command: string[]; log: string };

function file(): string {
  if (isMac) return join(homedir(), "Library/LaunchAgents", `${LABEL}.plist`);
  const config = process.env.XDG_CONFIG_HOME ?? "";
  return join(isAbsolute(config) ? config : join(homedir(), ".config"), "systemd/user", UNIT);
}

/** One that ends by itself (`vn stop`) stays ended until the next time; one that fails starts again. */
export function launchdPlist({ command, log }: Service): string {
  const string = (text: string) =>
    `<string>${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</string>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${string(LABEL)}
  <key>ProgramArguments</key><array>${command.map(string).join("")}</array>
  <key>WorkingDirectory</key>${string(homedir())}
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key>${string(log)}
  <key>StandardErrorPath</key>${string(log)}
</dict>
</plist>
`;
}

/**
 * What starts a program on Windows without a window. With no console at all, each program that it starts would open one:
 * this gives it one that nobody sees.
 */
const unseen = (command: string[]): string[] => [ofWindows("conhost.exe"), "--headless", ...command];

/** A command as Windows keeps it, which is one text. No path there can have a quote in it. */
export const windowsLine = (command: string[]): string =>
  command.map((word) => (/^[\w./\\:-]+$/.test(word) ? word : `"${word}"`)).join(" ");

/** `KillMode`: the terminals are a process of their own, and go on when Veynode stops. */
export function systemdUnit({ command, log }: Service, env: Record<string, string>): string {
  const path = (text: string) => text.replaceAll("%", "%%");
  const quoted = (text: string) => `"${path(text).replace(/["\\]/g, "\\$&")}"`;
  // It would put a variable in there.
  const word = (text: string) => quoted(text).replaceAll("$", "$$$$");
  return `[Unit]
Description=Veynode

[Service]
${Object.entries(env)
  .map(([name, value]) => `Environment=${quoted(`${name}=${value}`)}\n`)
  .join("")}WorkingDirectory=${path(homedir())}
ExecStart=${command.map(word).join(" ")}
Restart=on-failure
RestartSec=10
KillMode=process
TimeoutStopSec=25
StandardOutput=append:${path(log)}
StandardError=inherit

[Install]
WantedBy=default.target
`;
}

async function run(...command: string[]): Promise<string> {
  const said = await answerOf(command, process.env);
  if (said?.code !== 0) throw new Error(said?.text.trim() || `${command[0]} does not run here`);
  return said.text;
}

const domain = () => `gui/${userInfo().uid}`;

/**
 * So that a restart over SSH does not lose the desktop: then the one that is there now says how to find it. It fails
 * where this person has no systemd.
 */
async function desktop(): Promise<Record<string, string>> {
  const said = await run("systemctl", "--user", "show-environment");
  const known = hasDesktop() ? process.env : Object.fromEntries(said.split("\n").map((line) => line.split(/=(.*)/s)));
  return Object.fromEntries(DESKTOP.flatMap((name) => (known[name] ? [[name, known[name]]] : [])));
}

/**
 * Where a program still is after an update. install.sh leads its link to the new version and deletes the old one; npm puts
 * the new one in the old one's place.
 */
export function lasting(program: string): string {
  // By the name of its folder: a session over SSH may not follow the link.
  if (isWindows) return dirname(dirname(program)).toLowerCase() === PROGRAMS.toLowerCase() ? LINK : program;
  try {
    return realpathSync(LINK) === realpathSync(program) ? LINK : program;
  } catch {
    return program;
  }
}

export const hasService = () =>
  // The package says so itself, until the person turns it off in the settings of Windows.
  isPackaged ||
  (isWindows
    ? Bun.spawnSync([ofWindows("reg.exe"), "query", RUN, "/v", RUN_NAME], { windowsHide: true }).success
    : existsSync(file()));

/**
 * Starts it as Windows does at a login: that console ends at once when it is given an input that is empty, as a program
 * without a terminal has it. It answers with the number of that console, which ends with what is in it.
 */
export async function startUnseen(command: string[]): Promise<number> {
  const text = (words: string) => `'${words.replaceAll("'", "''")}'`;
  const [program = "", ...words] = unseen(command);
  const start = `(Start-Process -PassThru -WindowStyle Hidden -FilePath ${text(program)} -ArgumentList ${text(windowsLine(words))}).Id`;
  return Number((await run("powershell.exe", "-NoProfile", "-Command", start)).trim());
}

const AGAIN_MS = 10_000;
/**
 * How a program ends there that was killed: by `vn stop`, taskkill or in the Task Manager, which is also how one of ours
 * ends that cannot start, and by PowerShell.
 */
const KILLED = [1, 255];

/**
 * Runs this, and starts it again when it fails, as launchd and systemd do elsewhere: Windows does that only for the
 * services of the whole computer. It is over when that one ends by itself, or was killed.
 */
export async function keepRunning(command: string[], ms = AGAIN_MS): Promise<void> {
  for (;;) {
    const code = await Bun.spawn(command, { stdio: ["ignore", "inherit", "inherit"] }).exited;
    if (code === 0 || KILLED.includes(code)) return;
    console.error(`Veynode ended with ${code}, and starts again`);
    await Bun.sleep(ms);
  }
}

/** Has Windows start this whenever the person logs in. It is not started by that now. */
export async function startAtLogin([program = "", ...words]: string[]): Promise<void> {
  // The package says so itself.
  if (isPackaged) return;
  const line = windowsLine(unseen([lasting(program), ...words]));
  await run(ofWindows("reg.exe"), "add", RUN, "/v", RUN_NAME, "/t", "REG_SZ", "/d", line, "/f");
}

/**
 * Has the system start this now, and from then on whenever the person logs in. It fails where it cannot, and answers what
 * they have to know.
 */
export async function startService([program = "", ...words]: string[], log: string): Promise<string | undefined> {
  if (!isMac && !existsSync("/run/systemd/system")) throw new Error("there is no systemd here");
  const service = { command: [lasting(program), ...words], log };
  const text = isMac ? launchdPlist(service) : systemdUnit(service, await desktop());
  mkdirSync(dirname(file()), { recursive: true });
  writeFileSync(file(), text);
  if (isMac) {
    await load();
    return undefined;
  }
  await run("systemctl", "--user", "daemon-reload");
  await run("systemctl", "--user", "enable", UNIT);
  await run("systemctl", "--user", "restart", UNIT);
  // Else it ends when the person logs out. Not every computer lets them say so.
  const { username } = userInfo();
  await answerOf(["loginctl", "--no-ask-password", "enable-linger", username], process.env);
  const said = await answerOf(["loginctl", "show-user", username, "--property=Linger"], process.env);
  return said?.text.trim() === "Linger=no"
    ? `It ends when you log out, unless you run this once: sudo loginctl enable-linger ${username}`
    : undefined;
}

async function load(): Promise<void> {
  // Over SSH, while nobody is logged in at the Mac, there is none.
  await run("launchctl", "print", domain());
  await endService();
  for (let tries = 1; ; tries++) {
    try {
      await run("launchctl", "bootstrap", domain(), file());
      return;
    } catch (error) {
      if (tries === TRIES) throw error;
      await Bun.sleep(TRY_MS);
    }
  }
}

/** Ends it, if it runs. */
export async function endService(): Promise<void> {
  // Windows only starts it.
  if (isWindows) return;
  const command = isMac ? ["launchctl", "bootout", `${domain()}/${LABEL}`] : ["systemctl", "--user", "stop", UNIT];
  await answerOf(command, process.env);
}

/** Has it start no more. */
export async function removeService(): Promise<void> {
  if (isPackaged || !hasService()) return;
  if (isWindows) return void (await run(ofWindows("reg.exe"), "delete", RUN, "/v", RUN_NAME, "/f"));
  await endService();
  if (!isMac) await answerOf(["systemctl", "--user", "disable", UNIT], process.env);
  rmSync(file());
}
