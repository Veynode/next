import { copyFile, open, readFile, rename, rm, stat, utimes } from "node:fs/promises";

/** Git at work somewhere else is mostly done in less. */
const WAIT_MS = 3000;
const AGAIN_MS = 50;
/** Says in the lock whose it is. Git does not look at what is in it. */
const MARK = "veynode ";

/**
 * Takes the lock that Git takes for the index of a folder: until `work` is done nobody else stages, commits or goes to
 * another branch there. `replace` gives the folder another index, all of it at once.
 */
export async function holdIndex<T>(
  index: string,
  work: (replace: (from: string) => Promise<void>) => Promise<T>,
  waitMs = WAIT_MS,
): Promise<T> {
  const lock = `${index}.lock`;
  const until = Date.now() + waitMs;
  while (!(await take(lock))) {
    if (Date.now() >= until)
      throw new Error(`Git is at work in this folder. If it is not, something stopped it: then delete ${lock}`);
    await Bun.sleep(AGAIN_MS);
  }
  let held = true;
  try {
    return await work(async (from) => {
      await copyIndex(from, lock);
      await rename(lock, index);
      held = false;
    });
  } finally {
    if (held) await rm(lock, { force: true });
  }
}

/** With its time: a file that was changed after that is read again, and not taken for the same. */
export async function copyIndex(from: string, to: string): Promise<void> {
  const { atimeMs, mtimeMs } = await stat(from);
  await copyFile(from, to);
  await utimes(to, Math.floor(atimeMs) / 1000, Math.floor(mtimeMs) / 1000);
}

async function take(lock: string): Promise<boolean> {
  try {
    const file = await open(lock, "wx");
    await file.writeFile(`${MARK}${process.pid}`);
    await file.close();
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  // One of this program's that was ended with force: Git would refuse everything from then on.
  const said = await readFile(lock, "utf8").catch(() => "");
  if (said.startsWith(MARK) && !isRunning(Number(said.slice(MARK.length)))) await rm(lock, { force: true });
  return false;
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
