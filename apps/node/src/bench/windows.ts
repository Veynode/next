import type { DesktopPicture, DesktopWindow } from "@veynode/protocol";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { answerOf } from "../programs";

/** What agent-desktop says of one. `visible`: not in another space or hidden, where it has no picture. */
type Window = {
  id: string;
  app_name: string;
  title?: string;
  is_focused?: boolean;
  visible?: boolean;
  minimized?: boolean;
  bounds?: { width: number; height: number };
};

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
  const windows = (await ask(hands, ["list-windows"], "The windows there could not be listed")) as Window[];
  return windows
    .filter(({ visible, minimized, bounds }) => {
      const side = bounds ? Math.min(bounds.width, bounds.height) : LEAST_SIDE;
      return visible !== false && !minimized && side >= LEAST_SIDE;
    })
    .sort((a, b) => Number(b.is_focused ?? false) - Number(a.is_focused ?? false))
    .map(({ id, app_name, title }) => ({ id, app: app_name, title: title ?? "" }));
}

/** One window by itself, also where others cover it. */
export async function pictureOfWindow(hands: string[], id: string): Promise<DesktopPicture> {
  const folder = mkdtempSync(join(tmpdir(), "veynode-window-"));
  try {
    const path = join(folder, "window.png");
    await ask(hands, ["screenshot", `--window-id=${id}`, path], "No picture could be taken of this window");
    return await smallPicture(path, MOST_PIXELS);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** A PNG, smaller where the system can do that: a picture stays in the conversation for good. */
export async function smallPicture(path: string, most: number): Promise<DesktopPicture> {
  const small = path.replace(/png$/, "jpg");
  // A PNG has its size at the same place always. By itself sips would make a small picture larger.
  const png = readFileSync(path);
  const side = Math.min(most, Math.max(png.readUInt32BE(16), png.readUInt32BE(20)));
  const how = ["-s", "format", "jpeg", "-s", "formatOptions", "70", "-Z", String(side)];
  if (process.platform === "darwin") await answerOf(["/usr/bin/sips", ...how, path, "--out", small], process.env);
  const [file, mimeType] = existsSync(small) ? [small, "image/jpeg"] : [path, "image/png"];
  return { data: readFileSync(file).toString("base64"), mimeType };
}
