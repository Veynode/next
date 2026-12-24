import type { KeyboardInputEvent, WebContents } from "electron";

import { ask } from "./ask";

type Key = { type: string; key: string; text?: string; modifiers?: number; commands?: string[] };

/** The person is in the middle of a word until they have pressed no key for so long. */
const PAUSE_MS = 400;
const PATIENCE_MS = 10_000;
/** A script of this program's in the app or in a page has a world of its own. */
const OWN_WORLD = 999;
const run = (page: WebContents, code: string) => page.executeJavaScriptInIsolatedWorld(OWN_WORLD, [{ code }]);

const STARTS = /^(mousePressed|touchStart)$/;
/** A page takes the keyboard at the press, and with a finger when that is lifted. */
const PRESSES = /^(mousePressed|mouseReleased|touchStart|touchEnd)$/;
/** For some frames, until the page has it no more. */
const GIVE_BACK = `new Promise((done) => {
  let left = 6;
  const back = () => {
    if (window.held && document.activeElement?.localName === "webview") {
      document.activeElement.blur();
      window.held.focus({ preventScroll: true });
    }
    if (--left > 0) setTimeout(back, 8);
    else done(0);
  };
  back();
})`;

/** When the person last pressed a key in the app around the pages. */
let wroteAt = 0;
export const wrote = (): void => void (wroteAt = Date.now());

/** Until when what comes in a page is taken for an agent's doing, and not for the person's. */
const hands = new WeakMap<WebContents, number>();
/** It has come by then, also in a page that hangs and never says so. */
const COMES_MS = 1_000;
const AFTER_MS = 100;
export const isActedOn = (page: WebContents): boolean => (hands.get(page) ?? 0) > Date.now();

/** The pages that go on as if they had the keyboard, though the person has it somewhere else. */
const held = new WeakSet<WebContents>();

/**
 * What an agent does with its hand in a page of the window. Chromium gives a page the keyboard as soon as something is
 * pressed in it, and what its tools write goes to wherever the keyboard is: into the message, when the person writes
 * one. So the keyboard goes back at once, and what is written goes to the page itself.
 */
export async function actIn(page: WebContents, method: string, params: object, sessionId?: string): Promise<object> {
  const { type = "" } = params as { type?: string };
  const app = page.hostWebContents;
  const takesKeys = app !== null && PRESSES.test(type) && !page.isFocused();
  if (takesKeys && STARTS.test(type)) await begin(page, app);
  const asks = Promise.withResolvers<void>();
  const hear = (_event: unknown, said: string) => void (said === "Page.javascriptDialogOpening" && asks.resolve());
  page.debugger.on("message", hear);
  hands.set(page, Date.now() + COMES_MS);
  const done = doIn(page, method, params, sessionId);
  // What the page asks with `alert` holds up the answer, and the person writes on meanwhile.
  await Promise.race([done, asks.promise]).finally(() => {
    page.debugger.off("message", hear);
    hands.set(page, Date.now() + AFTER_MS);
  });
  // The app hears that the page took it only after this, and maybe in two steps.
  if (takesKeys) await run(app, GIVE_BACK);
  return await done;
}

async function doIn(page: WebContents, method: string, params: object, sessionId?: string): Promise<object> {
  if (method === "Input.insertText") await page.insertText((params as { text: string }).text);
  else if (method === "Input.dispatchKeyEvent") await press(page, params as Key);
  else return await ask(page, method, params, sessionId);
  return {};
}

async function begin(page: WebContents, app: WebContents): Promise<void> {
  const late = Date.now() + PATIENCE_MS;
  while (Date.now() - wroteAt < PAUSE_MS) {
    if (Date.now() > late) throw new Error("The person is writing something in the window now. Try again later");
    await new Promise((done) => setTimeout(done, PAUSE_MS / 4));
  }
  if (!held.has(page)) {
    held.add(page);
    // Else a list that has just opened would close again, as when the person goes to another window.
    await ask(page, "Emulation.setFocusEmulationEnabled", { enabled: true });
  }
  await run(app, `if (document.activeElement?.localName !== "webview") window.held = document.activeElement; 0`);
}

/** The person has it themselves now. */
export function letGo(page: WebContents): void {
  if (!held.delete(page)) return;
  void ask(page, "Emulation.setFocusEmulationEnabled", { enabled: false }).catch(() => {});
  if (page.hostWebContents) void run(page.hostWebContents, "window.held = undefined; 0").catch(() => {});
}

async function press(page: WebContents, { type, key, text, modifiers = 0, commands = [] }: Key): Promise<void> {
  const names = ["alt", "control", "meta", "shift"] as const;
  const how = {
    keyCode: key === " " ? "Space" : key.replace(/^Arrow/, ""),
    modifiers: names.filter((_, at) => modifiers & (1 << at)),
  } satisfies Partial<KeyboardInputEvent>;
  if (type === "keyUp") return page.sendInputEvent({ type: "keyUp", ...how });
  page.sendInputEvent({ type: "keyDown", ...how });
  if (text) page.sendInputEvent({ type: "char", ...how });
  for (const command of commands) await run(page, `document.execCommand(${JSON.stringify(command)}); 0`);
}
