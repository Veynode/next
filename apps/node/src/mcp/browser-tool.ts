import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

import type { Bench } from "../bench";
import { type AgentBrowser, isAboutItself, mustBeOfPage, wordsOf } from "../bench/web/agent-browser";
import { smallPicture } from "../bench/windows";
import { POINTER_COLOR } from "./computer-seat";
import { begin, gateOf, type InTurn, isOwn, type PageUser, webTabOf } from "./page-gate";
import { define, type OwnTool } from "./tool";

/** An agent gives up after a minute, in which the person may be asked too. */
const CALL_MS = 55_000;
const LEAST_MS = 10_000;
const MOST_PIXELS = 1400;

export const BROWSER_INSTRUCTIONS = `For the network requests, scripts, performance or React of such a \
page there is agent_browser. Do not start agent-browser in a shell for that: it would open another browser.`;

/** It would take https for an address without either, which no dev server has. */
const LOCAL = /^(localhost|127(\.\d+){3}|\[::1\])(:\d+)?([/?#]|$)/i;
const withHttp = ([command = "", ...rest]: string[]): string[] => [
  command,
  ...(/^(open|goto|navigate)$/.test(command) ? rest.map((word) => (LOCAL.test(word) ? `http://${word}` : word)) : rest),
];

/** Commands that change nothing the person could see. */
const ONLY_LOOKS = new Set([
  "snapshot",
  "get",
  "is",
  "screenshot",
  "console",
  "errors",
  "network",
  "vitals",
  "react",
  "wait",
]);

/** The tool by which an agent does with the page of a tab whatever agent-browser can. */
export function browserTool(bench: Bench, user: PageUser, browser: AgentBrowser, inTurn: InTurn): OwnTool {
  const run = async (tab: string, args: string[], until: number) => {
    const { url } = webTabOf(bench, tab, user.isTaken);
    if (url === "") throw new Error("There is no page in this tab yet");
    const gate = gateOf(user, begin(), tab, "all");
    if (!user.web.isOpen(tab)) await gate.allow(url);
    for (const word of wordsOf(args)) if (/^https?:\/\//i.test(word) && URL.canParse(word)) await gate.allow(word);
    const who = { name: user.pointer.name, color: user.pointer.color ?? POINTER_COLOR };
    return await user.web.act(tab, url, who, async (look, hand) => {
      await look.settled();
      await gate.enter(look);
      await hand.quiet();
      const running = browser.run(tab, args, {
        cwd: user.cwd,
        isFree: (at) => isOwn(at) || gate.isFree(at),
        ms: Math.max(until - Date.now(), LEAST_MS),
        reach: (hear) => user.web.reach(tab, who, hear),
      });
      const failed = await running.then(
        () => undefined,
        (error: Error) => error,
      );
      // It may have led the page to another site. The person is asked for that one before the agent hears of it.
      await gate.enter(look);
      if (failed) throw failed;
      return await running;
    });
  };
  return define({
    name: "agent_browser",
    title: "Use agent-browser",
    description:
      "Runs a command of agent-browser with the web page of a tab, such as network requests, eval, vitals, react tree, " +
      "set viewport, upload, a11y (what is wrong for a screen reader), network route (an answer of your own, or --abort). " +
      'Several in one call are much faster: ["batch", "--bail", "fill #name Ada", "click @e3", "wait --text Saved", ' +
      '"get text #total"], with JSON in single quotes. --observe after a click says which controls changed and which ' +
      'requests failed, but not other text. ["skills", "get", "core"] says more. The person sees the page.',
    reads: false,
    destroys: true,
    input: z.object({
      tab: z.string().optional().describe("The id of a web tab, from list_tabs or open_page. Only skills needs none"),
      args: z
        .array(z.string().max(100_000))
        .min(1)
        .max(100)
        .describe('The command and what follows it, each word by itself: ["click", "@e3"]. No shell reads it'),
    }),
    run: async ({ tab, args: given }) => {
      const until = Date.now() + CALL_MS;
      const args = withHttp(given);
      mustBeOfPage(args);
      if (isAboutItself(args)) return await browser.about(args, CALL_MS);
      if (tab === undefined) throw new Error("Say which `tab`");
      if (!ONLY_LOOKS.has(args[0]!)) user.onUse?.(tab);
      return await inTurn(tab, async () => {
        if (args[0] !== "screenshot" || args.some((word) => /\.(png|jpe?g|webp)$/i.test(word)))
          return await run(tab, args, until);
        const folder = mkdtempSync(join(tmpdir(), "veynode-page-"));
        try {
          const path = join(folder, "page.png");
          const said = await run(tab, [...args, path], until);
          return [
            { type: "image" as const, ...(await smallPicture(path, MOST_PIXELS)) },
            { type: "text" as const, text: said.replaceAll(path, "this picture") },
          ];
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      });
    },
  });
}
