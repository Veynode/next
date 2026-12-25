import { RequestError } from "@agentclientprotocol/sdk";

/** How long the agent before may take to let go of a session: Codex took up to 14 s on a computer with much to do. */
const FREE_MS = 30_000;
const LOOK_MS = 250;

// The words are those of Codex. Its own server outlives its adapter for a moment, and only one may write a session.
const isTaken = (error: unknown): boolean =>
  error instanceof RequestError &&
  (error.message + JSON.stringify(error.data ?? "")).includes("already has an active writer");

/** Opens a session, once the agent that had it before has let go of it. */
export async function onceFree<T>(open: () => Promise<T>): Promise<T> {
  const until = Date.now() + FREE_MS;
  for (;;) {
    try {
      return await open();
    } catch (error) {
      if (!isTaken(error) || Date.now() >= until) throw error;
      await Bun.sleep(LOOK_MS);
    }
  }
}
