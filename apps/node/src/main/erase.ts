import { existsSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";

import { removeFolder } from "../store/held";

const inside = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder) : []);

/** What the person loses with the folder of this node's data, in words. `home`: as in `Here`. */
export function whatIsKept(home: string): string[] {
  const chats = inside(join(home, "sessions")).length;
  // A chat without a folder has one here, and what the agent made for the person may be nowhere else.
  const made = inside(join(home, "folders")).filter((id) => inside(join(home, "folders", id)).length > 0).length;
  return [
    `${chats === 1 ? "1 chat" : `${chats} chats`}, and the files sent in them`,
    ...(made > 0
      ? [`what agents made in ${made === 1 ? "1 chat" : `${made} chats`} without a folder: ${join(home, "folders")}`]
      : []),
    ...(existsSync(join(home, "gateway")) ? ["your own gateway, with the accounts of everybody who uses it"] : []),
    "its settings, its keys, and where web pages signed you in",
  ];
}

/** Deletes all of it. Nothing may run on it any more. What is beside it in Veynode's folder belongs to others too. */
export async function erase(home: string): Promise<void> {
  // The folder may be a link to where there is more room: then that goes, and not only the link.
  if (existsSync(home)) await removeFolder(realpathSync(home));
  await removeFolder(home);
}
