/** The agents that were told to end and have not yet. One that does not react is killed, which takes a moment. */
const ending = new Set<Promise<unknown>>();

export function isEnding(exited: Promise<unknown>): void {
  ending.add(exited);
  void exited.finally(() => ending.delete(exited));
}

/** The node waits for this before it ends: after that there is nobody to kill them. */
export const agentsEnded = async (): Promise<void> => void (await Promise.all(ending));
