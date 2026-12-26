import { version as own } from "../../package.json";
import { besideProgram } from "../programs";
import type { Updater } from "../server/updates";

/** It downloads all of the package, and Windows may first look at each file in it. */
const CHANGED_MS = 15 * 60_000;
const CHECK_MS = 2 * 60_000;

/**
 * What scripts/build-msix.ts puts there. It speaks to the Microsoft Store, and Windows starts it again after an update.
 * `detached`: else it would end with this program, and Windows only starts again what it has ended itself.
 */
const helper = (word: string) =>
  Bun.spawn([besideProgram("store.exe"), word], {
    stdio: ["pipe", "pipe", "ignore"],
    windowsHide: true,
    detached: true,
  });

async function* linesOf(output: ReadableStream<Uint8Array<ArrayBuffer>>): AsyncGenerator<string> {
  let rest = "";
  for await (const part of output.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + part).split("\n");
    rest = lines.pop()!;
    yield* lines.map((line) => line.trim());
  }
}

const told = (line: string): [what: string, rest: string] => {
  const [what = "", ...rest] = line.split(" ");
  return [what, rest.join(" ")];
};

/** The words of the Store are for who writes programs. */
const WHY: Record<string, string> = {
  automatic:
    "The Microsoft Store may not update apps by itself on this computer now. Turn on App updates in its settings, or leave the metered network",
  battery: "The battery is too low",
  network: "The Microsoft Store waits for Wi-Fi",
};
const failure = (why: string) => new Error(WHY[why] ?? `The Microsoft Store could not do it: ${why || "it ended"}`);

/**
 * How a Veynode from the Microsoft Store gets the next version. Windows does not change a package while a program of it
 * runs, and this one always does: so it has to ask for that itself, once nobody uses it. All that runs ends then, the
 * terminals too.
 */
export function storeUpdater(hasWindow: () => boolean): Updater {
  /** It has got the next version, and waits: Windows starts only what has run for a minute. */
  let waiting: { helper: ReturnType<typeof helper>; lines: AsyncGenerator<string> } | undefined;

  const get = async (onShare: (share: number) => void) => {
    waiting?.helper.kill();
    const child = helper("get");
    const lines = linesOf(child.stdout);
    waiting = undefined;
    for (;;) {
      const { value, done } = await lines.next();
      const [what, rest] = told(done ? "failed" : value);
      if (what === "share") onShare(Number(rest));
      else if (what === "ready") break;
      else if (what === "failed") throw failure(rest);
    }
    waiting = { helper: child, lines };
  };

  return {
    version: own,
    endsAll: true,
    newest: async () => {
      const child = helper("check");
      const timer = setTimeout(() => child.kill(), CHECK_MS);
      const [what, rest] = told((await new Response(child.stdout).text()).trim());
      clearTimeout(timer);
      if (what === "none") return undefined;
      if (what !== "version") throw failure(rest);
      return Bun.semver.order(rest, own) > 0 ? rest : undefined;
    },
    get: async (_version, onShare) => await get(onShare),
    change: async () => {
      if (!waiting || waiting.helper.exitCode !== null) await get(() => {});
      const { helper: child, lines } = waiting!;
      waiting = undefined;
      void child.stdin.write(`install ${hasWindow() ? "desktop" : "start"}\n`);
      void child.stdin.flush();
      const timer = setTimeout(() => child.kill(), CHANGED_MS);
      // When it goes well this program ends here, with all of the package.
      const { value, done } = await lines.next();
      clearTimeout(timer);
      throw failure(told(done ? "failed" : value)[1]);
    },
  };
}
