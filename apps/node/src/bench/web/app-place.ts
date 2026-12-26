import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { rename, utimes } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";

import { answerOf, isWindows, ofWindows } from "../../programs";
import { removeFolder } from "../../store/held";
import { readJson, replaceFile } from "../../store/json-file";

/**
 * Veynode among the person's other apps, for who does not want to type `vn desktop` each time. On a Mac that is the app
 * itself, which the window then runs on: the Dock would show two of them otherwise. Elsewhere it is an entry in the menu,
 * which runs that command.
 */
const IS_MAC = process.platform === "darwin";
/** The second one is for a computer where another Veynode is there already, such as the one before this. */
const NAMES = ["Veynode", "Veynode Next"] as const;
const ENTRY = isWindows ? "Veynode.lnk" : "com.veynode.desktop.desktop";
const INSIDE = "Contents/Resources/app";
/** In the app: what it runs when the person starts it (main/window/starter.ts). */
export const OPENS = "opens.json";

/** Where this person's own apps are. Nothing there needs an administrator. */
export function appsFolder(): string {
  if (IS_MAC) return join(homedir(), "Applications");
  if (isWindows)
    return join(process.env.APPDATA ?? join(homedir(), "AppData/Roaming"), "Microsoft/Windows/Start Menu/Programs");
  const data = process.env.XDG_DATA_HOME ?? "";
  return join(isAbsolute(data) ? data : join(homedir(), ".local/share"), "applications");
}

type Said = { name?: string; version?: string };
const saidBy = (app: string) => readJson<Said>(join(app, INSIDE, "package.json"));

/** What Veynode has put there. */
export function placed(apps: string): string | undefined {
  const all = IS_MAC ? NAMES.map((name) => `${name}.app`) : [ENTRY];
  return all.map((name) => join(apps, name)).find((at) => (IS_MAC ? saidBy(at)?.name === "Veynode" : existsSync(at)));
}

export const removePlaced = async (apps: string): Promise<void> => {
  const at = placed(apps);
  if (at) await removeFolder(at);
};

/** The app a Mac has there, if it runs on this version of Electron. */
export function placedApp(apps: string, version: string): string | undefined {
  const at = IS_MAC ? placed(apps) : undefined;
  return at && saidBy(at)?.version === version ? at : undefined;
}

const isTaken = (name: string, folders: string[]) => folders.some((folder) => existsSync(join(folder, `${name}.app`)));

/** Under any other name than that of its file the Finder shows the file's. */
const show = (app: string, name: string) =>
  run("plutil", "-replace", "CFBundleDisplayName", "-string", name, join(app, "Contents/Info.plist"));

/**
 * Calls the app Veynode once the other one of that name is gone. Not while it runs: it starts more programs out of itself.
 * The Dock keeps it, as it is moved and not made again. `others`: as below.
 */
export async function takeName(apps: string, others = "/Applications"): Promise<void> {
  const [name, second] = NAMES;
  const at = IS_MAC ? placed(apps) : undefined;
  if (!at || basename(at) !== `${second}.app` || isTaken(name, [apps, others])) return;
  await show(at, name);
  await rename(at, join(apps, `${name}.app`));
}

/**
 * Puts the app there, in the place of an older one. `from`: the one that was made of Electron. On the disk both are one,
 * as long as nobody changes them. `starter`: what is in it. `others`: where another app may have the name.
 */
export async function placeApp(
  { from, version, starter, apps }: { from: string; version: string; starter: string; apps: string },
  others = "/Applications",
): Promise<void> {
  const name = NAMES.find((one) => !isTaken(one, [apps, others])) ?? NAMES[1];
  const at = placed(apps) ?? join(apps, `${name}.app`);
  if (existsSync(at) && !saidBy(at)) throw new Error(`${at} is there already, and is something else`);
  mkdirSync(apps, { recursive: true });
  // The Finder and Spotlight take none that begins with a dot for an app.
  const coming = join(apps, `.${basename(at)}-${crypto.randomUUID()}`);
  try {
    await run("cp", "-c", "-R", "-p", from, coming);
    cpSync(starter, join(coming, INSIDE), { recursive: true });
    replaceFile(join(coming, INSIDE, "package.json"), JSON.stringify({ name: "Veynode", main: "main.js", version }));
    await show(coming, basename(at, ".app"));
    await removeFolder(at);
    await rename(coming, at);
  } finally {
    rmSync(coming, { recursive: true, force: true });
  }
}

/** Gives an app of a Mac this icon, if it has another: Electron stays the same for many versions of Veynode. */
export async function giveIcon(app: string, icon: string): Promise<void> {
  if (!existsSync(app) || !existsSync(icon)) return;
  const at = join(app, "Contents/Resources/electron.icns");
  const wanted = readFileSync(icon);
  if (existsSync(at) && wanted.equals(readFileSync(at))) return;
  await Bun.write(`${at}.new`, wanted);
  await rename(`${at}.new`, at);
  // The Finder and the Dock keep the one before for as long as the app has the same time.
  const now = new Date();
  await utimes(app, now, now);
}

/** `opens`: what the app runs, which is elsewhere when Veynode was installed in another way. */
export function tellApp(app: string, opens: string[]): void {
  const file = join(app, INSIDE, OPENS);
  if (textOf(file) !== JSON.stringify(opens)) replaceFile(file, JSON.stringify(opens));
}

const textOf = (file: string): string | undefined => (existsSync(file) ? readFileSync(file, "utf8") : undefined);

/** Its file in the menu of a Linux desktop. */
export function desktopEntry(command: string[], icon: string): string {
  // Twice: once as every text in such a file, once as a word of a command. A % would stand for something.
  const word = (text: string) => `"${text.replace(/["`$\\]/g, "\\$&")}"`.replaceAll("\\", "\\\\").replaceAll("%", "%%");
  return `[Desktop Entry]
Type=Application
Name=Veynode
Comment=Your coding agents, terminals and desktops in one place
Exec=${command.map(word).join(" ")}
Icon=${icon.replaceAll("\\", "\\\\")}
Terminal=false
Categories=Development;
StartupWMClass=com.veynode.desktop
`;
}

/** Puts it into the menu of Linux or Windows. `icon`: a file that stays. */
export async function placeEntry(apps: string, command: string[], icon: string): Promise<void> {
  const at = join(apps, ENTRY);
  mkdirSync(dirname(at), { recursive: true });
  if (!isWindows) {
    const entry = desktopEntry(command, icon);
    if (textOf(at) !== entry) replaceFile(at, entry);
    return;
  }
  const text = (words: string) => `'${words.replaceAll("'", "''")}'`;
  // Without a console that the person would see for a moment.
  const words = ["--headless", ...command.map((one) => (/^[\w./\\:-]+$/.test(one) ? one : `"${one}"`))].join(" ");
  const script = [
    `$link = (New-Object -ComObject WScript.Shell).CreateShortcut(${text(at)})`,
    `$link.TargetPath = ${text(ofWindows("conhost.exe"))}`,
    `$link.Arguments = ${text(words)}`,
    `$link.IconLocation = ${text(icon)}`,
    "$link.Save()",
  ].join("; ");
  await run(ofWindows("WindowsPowerShell\\v1.0\\powershell.exe"), "-NoProfile", "-NonInteractive", "-Command", script);
}

async function run(...command: string[]): Promise<void> {
  const said = await answerOf(command, process.env, 60_000);
  if (said?.code !== 0) throw new Error(said?.text.trim() || `${command[0]} did not end as it should`);
}
