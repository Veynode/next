import type { AskNode } from "./ask-node";

/** `vn desktop`: has the node that runs here open its window. The first time it gets the browser for that. */
export async function openDesktop(ask: AskNode): Promise<void> {
  const isTerminal = process.stdout.isTTY === true;
  let told = false;
  await ask("web/install", {}, (message) => {
    if (message.event !== "web_engines" || message.webEngines.own.coming === undefined) return;
    const { coming, bytes } = message.webEngines.own;
    const what = `Getting Electron, which the window needs once (${Math.round(bytes / 1e6)} MB)`;
    if (isTerminal) process.stdout.write(`\r${what} … ${Math.floor(coming * 100)}%`);
    else if (!told) console.log(what);
    told = true;
  }).finally(() => told && isTerminal && process.stdout.write("\n"));
  await ask("window/open", {});
}
