import type { DesktopPicture, DesktopWindow, ScreenBox } from "@veynode/protocol";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { answerOf } from "../programs";
import { opaqueBox } from "./opaque";
import { tidyAway } from "../store/held";

/** What agent-desktop says of one. `visible`: not in another space or hidden, where it has no picture. */
type Window = {
  id: string;
  app_name: string;
  pid?: number;
  title?: string;
  is_focused?: boolean;
  visible?: boolean;
  minimized?: boolean;
  bounds?: ScreenBox;
};

type Permissions = { screen_recording?: { state: string } };

const ANSWER_MS = 10_000;
/** What is lower or narrower is a strip that an app draws over its window, and not one itself. */
const LEAST_SIDE = 60;
/** The longer side, in pixels: small text can still be read. */
const MOST_PIXELS = 2000;

/** `hands`: how agent-desktop is started. `failed`: what the person reads when it could not. */
async function ask(hands: string[], args: string[], failed: string): Promise<unknown> {
  const said = await answerOf([...hands, ...args], process.env, ANSWER_MS);
  if (!said) throw new Error("The computer did not answer in time");
  let answer: { ok: boolean; data?: unknown; error?: { code?: string } };
  try {
    answer = JSON.parse(said.text.split("\n", 1)[0]!) as typeof answer;
  } catch (cause) {
    // It did not even start.
    throw new Error(failed, { cause });
  }
  const { ok, data, error } = answer;
  if (ok) return data;
  throw new Error(
    error?.code === "PERM_DENIED"
      ? "macOS does not let Veynode do this yet: open Settings, Computer use, on that computer"
      : failed,
  );
}

/** The windows a picture can be taken of, the one in front first. */
export async function listWindows(hands: string[]): Promise<DesktopWindow[]> {
  return (await windowsThere(hands)).map(({ id, app_name, title }) => ({ id, app: app_name, title: title ?? "" }));
}

/** The one that is in front of the others of a program, by its process. `bounds`: where it is on the screen. */
export const frontWindow = async (hands: string[], pid: number): Promise<Pick<Window, "id" | "bounds"> | undefined> =>
  (await windowsThere(hands)).find((window) => window.pid === pid);

async function windowsThere(hands: string[]): Promise<Window[]> {
  const windows = (await ask(hands, ["list-windows"], "The windows there could not be listed")) as Window[];
  return windows
    .filter(({ visible, minimized, bounds }) => {
      const side = bounds ? Math.min(bounds.width, bounds.height) : LEAST_SIDE;
      return visible !== false && !minimized && side >= LEAST_SIDE;
    })
    .sort((a, b) => Number(b.is_focused ?? false) - Number(a.is_focused ?? false));
}

/** One window by itself, also where others cover it. */
export const pictureOfWindow = (hands: string[], id: string): Promise<DesktopPicture> =>
  take(hands, `--window-id=${id}`, MOST_PIXELS, "No picture could be taken of this window");

/** What is in a window, as agent-desktop tells it. */
export const readWindow = (hands: string[], id: string): Promise<unknown> =>
  ask(hands, ["snapshot", `--window-id=${id}`, "--compact", "--max-depth", "20"], "This window could not be read");

/** All that the main display shows. Without the permission macOS would ask the person at that computer for it. */
export async function pictureOfScreen(hands: string[], most: number): Promise<DesktopPicture> {
  const failed = "No picture could be taken of the screen";
  if (process.platform === "darwin") {
    const { screen_recording } = (await ask(hands, ["permissions"], failed)) as Permissions;
    if (screen_recording?.state !== "granted") throw new Error(failed);
  }
  return take(hands, "--screen=0", most, failed);
}

async function take(hands: string[], what: string, most: number, failed: string): Promise<DesktopPicture> {
  const folder = mkdtempSync(join(tmpdir(), "veynode-window-"));
  try {
    const path = join(folder, "picture.png");
    await ask(hands, ["screenshot", what, path], failed);
    return await smallPicture(path, most);
  } finally {
    tidyAway(folder);
  }
}

/** A PNG made smaller: a picture stays in the conversation for good. */
export async function smallPicture(path: string, most: number): Promise<DesktopPicture> {
  const small = path.replace(/png$/, "jpg");
  // A PNG has its size at the same place always. By itself sips would make a small picture larger.
  const png = readFileSync(path);
  // A window comes with its shadow, which would be a white frame.
  const window = opaqueBox(png);
  const [width, height] = window ? [window.width, window.height] : [png.readUInt32BE(16), png.readUInt32BE(20)];
  const side = Math.min(most, Math.max(width, height));
  const cut = window ? ["-c", `${height}`, `${width}`, "--cropOffset", `${window.y}`, `${window.x}`] : [];
  if (process.platform === "darwin" && window) await answerOf(["/usr/bin/sips", ...cut, path], process.env);
  const how = ["-s", "format", "jpeg", "-s", "formatOptions", "70", "-Z", String(side)];
  // sips leaves the see-through corners of a window white, Bun makes them black. Elsewhere windows have none.
  if (process.platform === "darwin") await answerOf(["/usr/bin/sips", ...how, path, "--out", small], process.env);
  else await new Bun.Image(path).resize(side, side, { fit: "inside" }).jpeg({ quality: 70 }).write(small);
  const [file, mimeType] = existsSync(small) ? [small, "image/jpeg"] : [path, "image/png"];
  return { data: readFileSync(file).toString("base64"), mimeType };
}
