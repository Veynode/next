import { join } from "node:path";

import { version } from "../../package.json";
import { keyIn } from "./json-file";

/**
 * What a page has to know to connect. Which page it is, a browser says truthfully, but any other program can say
 * anything: one of another account on this computer, or in a container. Only the person's account can read this.
 */
export const linkKey = (home: string): string => keyIn(join(home, "link-key"), "base64url");

const proofOf = (key: string, nonce: string) => new Bun.CryptoHasher("sha256", key).update(nonce).digest("hex");

/** What a node says to `runningNode`: its version, that it has the key, without saying that, and which process it is. */
export const answerTo = (key: string, nonce: string) => `${version} ${proofOf(key, nonce)} ${process.pid}`;

/** `pid`: those up to 0.2.0-beta.3 do not say it. */
export type Running = { version: string; pid: number | undefined };

/** The node on this port, if it has this key. Anything may listen there, so it is not told the key. */
export async function runningNode(port: number, origin: string, key: string): Promise<Running | undefined> {
  const nonce = crypto.randomUUID();
  try {
    const answer = await fetch(`http://127.0.0.1:${port}/link?nonce=${nonce}`, {
      headers: { origin },
      // One that was stopped with Ctrl+Z takes the connection and says nothing.
      signal: AbortSignal.timeout(3_000),
    });
    const [running = "", proof, pid] = (await answer.text()).split(" ");
    return proof === proofOf(key, nonce) ? { version: running, pid: Number(pid) || undefined } : undefined;
  } catch {
    return undefined;
  }
}
