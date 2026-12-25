import { type Place, watchFolders } from "./folder-watch";

/** Beside what the system tells: it may miss something, and says nothing of what is behind a link. */
const LOOK_MS = 10_000;
/** Where folders cannot be watched. While a build writes all the time, it is looked no more often either. */
const POLL_MS = 2000;
/** Whoever writes a file does it in several steps. */
const SETTLE_MS = 100;
/** While changes go on, it rests at least this many times what a look takes: as the watch of Git does (`apps/git`). */
const REST = 4;
/** What is between a page and here may end a request that is quiet for longer. */
const WAIT_MS = 25_000;

type Asked<Found> = {
  look: () => Promise<Found | null>;
  isWanted: () => boolean;
  /** Where a change would be. Asked once a look has said that it may be seen. */
  where: () => Promise<Place>;
  /** What the page follows, and the version it has of it. */
  follows: string;
  known: string | undefined;
};

/**
 * Until when it rests, by what is followed and the version told last: a page asks again after each answer. One that has
 * nothing yet, or an older version, does not wait for its first look.
 */
const resting = new Map<string, number>();

/**
 * What `look` finds as soon as it finds something, or null after a while. A page that wants to be up to date asks again
 * after each answer: a phone twice a minute, and the disk is looked at from here.
 */
export async function news<Found extends { version: string }>({
  look,
  isWanted,
  where,
  follows,
  known,
}: Asked<Found>): Promise<Found | null> {
  const until = Date.now() + WAIT_MS;
  const rest = async (atLeast: number) => {
    const now = Date.now();
    const left = (resting.get(`${follows}\n${known}`) ?? 0) - now;
    const ms = Math.min(Math.max(atLeast, left), until - now);
    if (ms > 0) await Bun.sleep(ms);
  };
  let hasChanged = false;
  let goOn = () => {};
  let end: (() => void) | undefined;
  const heard = {
    changed: () => {
      hasChanged = true;
      goOn();
    },
    failed: () => {
      end = undefined;
      goOn();
    },
  };
  try {
    await rest(0);
    for (let isFirst = true; ; isFirst = false) {
      const isAfterChange = hasChanged;
      hasChanged = false;
      const from = Date.now();
      const found = await look();
      const now = Date.now();
      if (known !== undefined && (found !== null || isAfterChange))
        restUntil(`${follows}\n${found?.version ?? known}`, now + Math.max(POLL_MS, REST * (now - from)));
      if (found !== null || !isWanted() || now >= until) return found;
      if (isFirst) {
        end = watchFolders(await where(), heard);
        // What changes while a watch begins may not be heard.
        if (end) {
          await Bun.sleep(SETTLE_MS);
          hasChanged = false;
          continue;
        }
      }
      if (!hasChanged) {
        const { promise, resolve } = Promise.withResolvers<void>();
        goOn = resolve;
        const timer = setTimeout(resolve, Math.min(end ? LOOK_MS : POLL_MS, until - now));
        await promise;
        clearTimeout(timer);
      }
      if (hasChanged) await rest(SETTLE_MS);
    }
  } finally {
    end?.();
  }
}

function restUntil(told: string, time: number): void {
  const now = Date.now();
  for (const [other, until] of resting) if (until <= now) resting.delete(other);
  resting.set(told, time);
}
