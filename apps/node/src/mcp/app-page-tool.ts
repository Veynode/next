import { tmpdir } from "node:os";
import { z } from "zod";

import { type AgentBrowser, mustBeOfPage } from "../bench/web/agent-browser";
import type { Computer, OwnUser } from "./computer";
import type { Need } from "./consent";
import { define, type OwnTool } from "./tool";

const CALL_MS = 45_000;
const PAGES_MS = 3000;

const controlling = (app: string): Need => ({
  id: `page ${app.toLowerCase()}`,
  title: `Control ${app} from inside`,
  text:
    `The agent wants to open ${app} so that it can use the page it is made of. It can then read and do everything in ` +
    `it, with your account there. Until ${app} is closed, every other program on this computer could do that too.`,
  once: false,
  bypassed: true,
});

/** The apps that were opened for this, by name. `pid`: the port may be another program's once that one has ended. */
export type OpenApps = Map<string, { pid: number; port: number }>;

/**
 * An app that is a web page in a window, as with Electron, used as such: quicker and surer than what a screen reader
 * finds in it. It has to be started for that. Only on this computer, where the port is.
 */
export function appPageTool(computer: Computer, user: OwnUser, browser: AgentBrowser, open: OpenApps): OwnTool {
  const run = (command: string, args: Record<string, unknown>) =>
    computer.run(user, { command, args, acts: command === "launch" });
  const isRunning = async (app: string, pid: number) =>
    await run("list_windows", { app }).then(
      (windows) => (windows as { pid?: number }[]).some((window) => window.pid === pid),
      () => false,
    );
  const portOf = async (app: string): Promise<number> => {
    const known = open.get(app.toLowerCase());
    if (known && (await isRunning(app, known.pid))) return known.port;
    open.delete(app.toLowerCase());
    const said = await run("launch", { app, cdp: 0 }).catch((error: Error) => {
      if (!error.message.includes("cdp_requires")) throw error;
      throw new Error(
        `${app} is open already, and not for this. Ask the person whether you may close it and open it again: ` +
          "computer_close_app, then this once more. Or use the other computer_* tools",
      );
    });
    const { pid, cdp } = said as { pid?: number; cdp?: { port?: number } };
    // Without a port agent-browser would start a browser of its own.
    if (pid === undefined || !cdp?.port) throw new Error(`${app} has no page that can be used`);
    open.set(app.toLowerCase(), { pid, port: cdp.port });
    return cdp.port;
  };
  return define({
    name: "computer_app_page",
    title: "Use the page of an app",
    description:
      "Opens an app that is made with Electron or Chromium, such as Slack or VS Code, and runs a command of " +
      'agent-browser in its page, much faster than clicks: ["snapshot", "-i"], ["click", "@e3"], ["fill", "@e1", "Ada"], ' +
      '["tab"] for its windows, ["batch", "--bail", "click @e3", "wait --text Saved"] for several at once. An app that ' +
      "is open has to be closed first. The person is asked. Its menus and dialogs are for the other computer_* tools.",
    reads: false,
    input: z.object({
      app: z.string().min(1).max(100),
      args: z.array(z.string().max(100_000)).min(1).max(100).describe("The command and what follows it, word by word"),
    }),
    run: async ({ app, args }) => {
      mustBeOfPage(args, NOT_IN_AN_APP);
      return await computer.let(user, { app, needs: controlling(app), ms: CALL_MS }, async (signal, checkPages) => {
        const port = await portOf(app);
        signal.throwIfAborted();
        checkPages(await pagesAt(port));
        const said = await browser.runInApp(port, args, { cwd: tmpdir(), ms: CALL_MS, signal });
        // It may have gone to another page, or closed the app.
        checkPages(await pagesAt(port).catch(() => []));
        return said;
      });
    },
  });
}

/** The addresses of all that an app shows. */
async function pagesAt(port: number): Promise<string[]> {
  const answer = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(PAGES_MS) });
  return ((await answer.json()) as { url?: string }[]).flatMap(({ url }) => url ?? []);
}

/** It stays the app it is, and what it is signed in with stays in it. */
const NOT_IN_AN_APP = new Set(["open", "goto", "navigate", "cookies"]);
