import type { AgentSignIn, SignInPage } from "@veynode/protocol";
import { homedir } from "node:os";

import { codeOf, endGroup, find, outside, OWN_GROUP } from "../programs";
import { isSignedIn } from "./agent-info";
import { type AgentProgram, environment, signInLineOf } from "./agents";
import { catchPages } from "./page-catcher";

/** For the person, in the browser. */
const SIGN_IN_MS = 15 * 60_000;
/** Of those agents that Veynode knows by itself. */
export const [UNSEEN, IN_TERMINAL] = ["own", "terminal"];

/** How one signs in to an agent with its own program. The first is the one to take. */
export function ownWays(program: AgentProgram): AgentSignIn[] {
  if (signInLineOf(program) === undefined) return [];
  return [
    ...(program.signInWith?.unseen
      ? [{ id: UNSEEN!, name: "Sign in with your account", place: "browser" as const, isUsual: true as const }]
      : []),
    { id: IN_TERMINAL!, name: "Use a terminal", place: "terminal" },
  ];
}

const CODE = /(?:^|\bcode\W+)\s*([A-Z0-9]{4,}-[A-Z0-9]{4,})\s*$/m;
const WANTS_CODE = /\bpaste\b[^\n]*\bcode\b/i;
const SIGNS_IN = /auth|log-?in|sign-?in|device|activate/i;

/** The page that such a program tells to open, once it has printed all of its address. */
export function pageIn(printed: string): SignInPage | undefined {
  const text = Bun.stripANSI(printed);
  const urls = [...text.matchAll(/https:\/\/\S+(?=\s)/g)].map(([url]) => url).filter((url) => URL.canParse(url));
  // It may speak of its terms or its help before.
  const url = urls.find((one) => SIGNS_IN.test(one)) ?? urls[0];
  if (!url) return undefined;
  const code = CODE.exec(text)?.[1];
  return { url, ...(code && { code }), ...(WANTS_CODE.test(text) && { takesCode: true as const }) };
}

/** Why it ended, which it says last, maybe behind its own question. That alone is no reason. */
export const reasonIn = (printed: string): string =>
  Bun.stripANSI(printed)
    .trim()
    .split("\n")
    .at(-1)!
    .replace(/^.*>(?: |$)/, "")
    .trim();

/** While the person is at it, it is asked so often whether they are signed in. */
const LOOK_MS = 2000;
/** Once it has ended, its last words are here by then. */
const SAID_MS = 1000;
/** So long the program may take to end by itself once they are. */
const ENDS_MS = 2000;

type Told = {
  onPage: (page: SignInPage) => void;
  takes: (give: (code: string) => void) => void;
  signal: AbortSignal;
  lookMs?: number;
};

/**
 * Signs in with the agent's own program, whose terminal nobody sees: only the page and the code are the person's.
 * Resolves when somebody is signed in, by the agent's word and not by what the program prints or whether it ends.
 * `isAway`: the person is at another device. Then no browser opens at this one, and a page that leads back to it is
 * no use.
 */
export async function signInItself(
  program: AgentProgram,
  isAway: boolean,
  { onPage, takes, signal, lookMs = LOOK_MS }: Told,
): Promise<void> {
  const { name, cli, own, signInWith } = program;
  const path = own?.() ?? (cli && find(cli));
  if (!path || !signInWith?.unseen) throw new Error(`Nobody knows here how to sign in to ${name}`);
  // With somebody signed in already, only the end of the program says that it is another one now.
  const wasIn = (await isSignedIn(program)) !== false;
  signal.throwIfAborted();
  const env = environment();
  let printed = "";
  let told = "";
  const tell = (page: SignInPage | undefined) => {
    const now = JSON.stringify(page);
    if (page && now !== told) onPage(page);
    told = now;
  };
  // What it prints is the better one: the page may give a code there.
  const catching = catchPages(env, (url) => pageIn(printed) ?? tell({ url }), !isAway);
  const args = ((isAway && signInWith.away) || signInWith.here).split(" ");
  const child = Bun.spawn(outside([path, ...args]), {
    cwd: homedir(),
    env: { ...env, ...catching.env },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    detached: OWN_GROUP,
    windowsHide: true,
  });
  takes((code) => {
    void child.stdin.write(`${code.trim()}\n`);
    void child.stdin.flush();
  });
  const listen = async (stream: ReadableStream<Uint8Array<ArrayBuffer>>) => {
    for await (const words of stream.pipeThrough(new TextDecoderStream())) {
      printed += words;
      const page = pageIn(printed);
      if (page) tell(page);
    }
  };
  const over = new AbortController();
  const { promise: ends, reject: end } = Promise.withResolvers<never>();
  const stopped = () => end(new Error(`The sign-in to ${name} was stopped`));
  signal.addEventListener("abort", stopped, { signal: over.signal });
  const late = setTimeout(() => end(new Error(`The sign-in to ${name} took too long`)), SIGN_IN_MS);
  // What it started may hold its output open for long.
  const isOut = Promise.race([
    Promise.all([listen(child.stdout), listen(child.stderr)]),
    child.exited.then(() => Bun.sleep(SAID_MS)),
  ]);
  const ended = isOut.then(() => codeOf(child));
  const seen = async () => {
    while (!over.signal.aborted) {
      await Bun.sleep(lookMs);
      if (!over.signal.aborted && (await isSignedIn(program))) return;
    }
  };
  const itself = async () => {
    const code = await ended;
    const isIn = await isSignedIn(program);
    // With one from before still signed in, only its code says that the new one is not. Bun may have missed that.
    if (isIn !== false && (code === 0 || (isIn && (!wasIn || code === undefined)))) return;
    throw new Error(reasonIn(printed) || `${name} still says that nobody is signed in`);
  };
  try {
    await Promise.race([ends, itself(), ...(wasIn ? [] : [seen()])]);
    // It may still be writing down what it has got.
    await Promise.race([ended, Bun.sleep(ENDS_MS)]);
  } finally {
    over.abort();
    clearTimeout(late);
    endGroup(child);
    catching.stop();
  }
}
