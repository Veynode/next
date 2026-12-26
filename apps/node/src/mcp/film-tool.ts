import { fileURLToPath } from "node:url";
import { z } from "zod";

import type { Bench } from "../bench";
import type { Film } from "../bench/web/film";
import { POINTER_COLOR } from "./computer-seat";
import { begin, type Call, gateOf, type PageUser, webTabOf } from "./page-gate";
import { badgePicture } from "./pointer-picture";
import { define, type OwnTool, words } from "./tool";

export const RECORD_PAGE = "record_page";

export const FILM_INSTRUCTIONS = `What only shows in motion, such as an animation or a way through several steps, show the \
person as a short video with ${RECORD_PAGE}.`;

/** What the tool needs beside a page. */
export type Filming = {
  web: Required<Pick<PageUser["web"], "film" | "develop">>;
  keep: NonNullable<PageUser["keep"]>;
  /** Passes once the agent may see all that is on the page now. */
  mustSee: (tab: string, call: Call) => Promise<void>;
};

/** Films the page of a tab while the agent uses it. `OwnCalls` puts the video into the conversation. */
export function filmTool(bench: Bench, user: PageUser, { web, keep, mustSee }: Filming): OwnTool {
  const films = new Map<string, Film>();
  return define({
    name: RECORD_PAGE,
    title: "Record a web page",
    description:
      "Makes a video of the web page of a tab, without sound, and shows it to the person in the conversation. Only that " +
      "page is in it, with your pointer. Where nothing happens, as while you think, is left out. A minute at most. " +
      'Call it with "start", do it once with use_page, and call it with "stop". Try it before you record it, and then get ' +
      "the page as new: open_page with `reload`. When a step goes wrong in the recording, get it as new again and start " +
      "anew, so that the person sees it done once and right. For what stands still a picture is enough.",
    reads: false,
    input: z.object({
      tab: z.string().describe("The id of a web tab, from list_tabs or open_page"),
      do: z.enum(["start", "stop"]).describe("Start anew when it went wrong: what was recorded is dropped then"),
      title: words(80).optional().describe("With stop: what it shows, in a few words of the person's language"),
    }),
    run: async ({ tab, do: what, title }) => {
      if (what === "start") {
        films.delete(tab);
        const { url } = webTabOf(bench, tab, user.isTaken);
        const call = begin();
        await mustSee(tab, call);
        const gate = gateOf(user, call, tab);
        const { turns } = user.consent;
        // It comes up now and not at the first step, which would change its size in the middle of the film.
        user.onUse?.(tab);
        const film = await web.film(tab, url, {
          isFree: () => user.consent.turns === turns && !user.isTaken(tab),
          may: gate.isSeen,
        });
        films.set(tab, film);
        await film.settle();
        return `It records. Now do what is to be seen, and then call ${RECORD_PAGE} with "stop"`;
      }
      const film = films.get(tab);
      if (!film) throw new Error('Nothing is recorded in this tab. "start" begins it');
      films.delete(tab);
      await film.rest();
      const filmed = await film.end();
      if (filmed.shots.length === 0) throw new Error("There is nothing in it that you may show");
      const { color = POINTER_COLOR, id, icon } = user.pointer;
      const who = { color, badge: badgePicture(id, icon).toString("base64") };
      const data = await web.develop(tab, filmed, who);
      const name = `${title ?? "Recording"}.mp4`;
      const link = keep(name, data);
      const long = `The person has the video in the conversation now, ${Math.round(filmed.end / 100) / 10} s long: do not show it again`;
      const cut = filmed.isCut ? ". It went on for longer, and only the first minute is in it" : "";
      return [
        { type: "resource_link", uri: link, name, size: data.length },
        { type: "text", text: `${long}${cut}. The file is ${fileURLToPath(link)}` },
      ];
    },
  });
}
