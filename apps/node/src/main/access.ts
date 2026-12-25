import { closeSync, openSync } from "node:fs";
import { dirname, join } from "node:path";

import { version } from "../../package.json";
import { answerOf } from "../programs";
import { becomeAlone } from "./alone";
import { placeHolder } from "./holder";

/** Says to the node that it runs through the holder, and by which path that is. */
const HELD_BY = "VEYNODE_HELD_BY";
const TRY_MS = 10_000;

/**
 * Has macOS ask in the name of a program that stays the same over updates, and not of this one, which it would know by
 * its bytes: becomes that program, which starts this one again. It answers with the path of it once that is so, and with
 * nothing where there is none, or where it cannot start this one: then macOS asks again after each update.
 */
export async function throughHolder(root: string, words: string[]): Promise<string | undefined> {
  const heldBy = process.env[HELD_BY];
  // Not for what this one starts.
  delete process.env[HELD_BY];
  if (heldBy !== undefined) return heldBy;
  if (process.platform !== "darwin" || !Bun.isStandaloneExecutable) return undefined;
  try {
    const holder = placeHolder(join(dirname(process.execPath), "holder", "access"), root, "access");
    if (holder === undefined) return undefined;
    // It would take the place of this one before it says no.
    const said = await answerOf([holder, process.execPath, "version"], process.env, TRY_MS);
    if (said?.code !== 0 || said.text.trim() !== version) throw new Error(said?.text.trim() || "It says nothing");
    process.env[HELD_BY] = holder;
    return becomeAlone([holder, process.execPath, ...words]);
  } catch (error) {
    delete process.env[HELD_BY];
    console.warn("macOS will ask for its permissions again after an update:", error);
    return undefined;
  }
}

/** Whether this process itself gets at every file: macOS may give that only to one that starts after it was allowed. */
export function hasFullDisk(): boolean {
  try {
    // As the holder does: see scripts/build-holder.ts.
    closeSync(openSync("/Library/Application Support/com.apple.TCC/TCC.db", "r"));
    return true;
  } catch {
    return false;
  }
}
