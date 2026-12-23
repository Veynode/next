import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const NAME = "Veynode Computer Use";
const PROGRAM = join(`${NAME}.app`, "Contents", "MacOS", NAME);

/**
 * The program that holds the permissions of macOS for those that see and control this computer, which are started
 * through it. macOS knows it by its bytes, so it lives in `home`, outside every version of Veynode, and an update leaves
 * it as it is: only one with a higher revision takes its place, and then the person has to allow it again. `brought`: the
 * folder of the one that came with this version. Undefined where there is none.
 */
export function placeHolder(brought: string, home: string): string | undefined {
  const folder = join(home, "computer-use");
  const offered = revisionOf(brought);
  if (offered > revisionOf(folder)) {
    const app = join(folder, `${NAME}.app`);
    const coming = join(folder, `coming-${process.pid}`);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    cpSync(join(brought, `${NAME}.app`), coming, { recursive: true });
    rmSync(app, { recursive: true, force: true });
    renameSync(coming, app);
    writeFileSync(join(folder, "revision"), `${offered}\n`);
  }
  const program = join(folder, PROGRAM);
  return existsSync(program) ? program : undefined;
}

/** 0: there is none. */
function revisionOf(folder: string): number {
  if (!existsSync(join(folder, PROGRAM))) return 0;
  try {
    return Number(readFileSync(join(folder, "revision"), "utf8")) || 0;
  } catch {
    return 0;
  }
}
