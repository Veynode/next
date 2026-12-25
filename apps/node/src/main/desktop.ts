import { existsSync } from "node:fs";
import { join } from "node:path";

import { appsFolder, placed } from "../bench/web/app-place";
import { isWindows } from "../programs";
import { replaceFile } from "../store/json-file";
import type { AskNode } from "./ask-node";
import { isYes, type Person } from "./person";

const WHERE =
  process.platform === "darwin"
    ? "your Applications folder"
    : isWindows
      ? "the Start menu"
      : "the menu of your desktop";

const ASKED = "app-asked.json";

/** Once: whoever does not want it is not asked each time, and whoever throws it away has said so. */
export async function wantsApp(home: string, somebody: Person | undefined): Promise<boolean> {
  const file = join(home, ASKED);
  if (!somebody || existsSync(file) || placed(appsFolder())) return false;
  const wants = isYes(
    await somebody.ask(`Add Veynode to ${WHERE}, to open it from there and not with this command? [y/N] `),
  );
  replaceFile(file, JSON.stringify({ wants }));
  if (!wants) console.log("Later you can add it in Settings, Browser");
  return wants;
}

/**
 * `vn desktop`: has the node that runs here open its window. The first time it gets the browser for that. `isApp`: the
 * person wants it with their other apps. The window then runs from there, so that comes first.
 */
export async function openDesktop(ask: AskNode, isApp = false): Promise<void> {
  const isTerminal = process.stdout.isTTY === true;
  let told = false;
  const hear: Parameters<AskNode>[2] = (message) => {
    if (message.event !== "web_engines" || message.webEngines.own.coming === undefined) return;
    const { coming, bytes } = message.webEngines.own;
    const what = `Getting Electron, which the window needs once (${Math.round(bytes / 1e6)} MB)`;
    if (isTerminal) process.stdout.write(`\r${what} … ${Math.floor(coming * 100)}%`);
    else if (!told) console.log(what);
    told = true;
  };
  const endLine = () => void (told && isTerminal && process.stdout.write("\n"));
  if (isApp)
    await ask("window/place", { on: true }, hear)
      .finally(endLine)
      .then(
        () => console.log(`Added: ${placed(appsFolder())}`),
        (error: Error) => console.error(`It could not be added: ${error.message}`),
      );
  told = false;
  await ask("window/open", {}, hear).finally(endLine);
}
