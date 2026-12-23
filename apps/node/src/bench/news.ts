/** So long a change may go unseen. */
const LOOK_MS = 2000;
/** What is between a page and here may end a request that is quiet for longer. */
const WAIT_MS = 25_000;

/**
 * What `look` finds as soon as it finds something, or null after a while. A page that wants to be up to date asks again
 * after each answer: a phone twice a minute, and the disk is looked at from here.
 */
export async function news<Found>(look: () => Promise<Found | null>, isWanted: () => boolean): Promise<Found | null> {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    const found = await look();
    if (found !== null || !isWanted() || Date.now() >= until) return found;
    await Bun.sleep(LOOK_MS);
  }
}
