import { mediaType } from "@veynode/protocol";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";

import { isElsewhere } from "../bench/elsewhere";
import { readFile } from "../bench/file";
import { plainPath } from "../programs";
import { define, type OwnTool, words } from "./tool";

export const SHOW_RESULT = "show_result";

export const SHOW_INSTRUCTIONS = `What the person asked for and can be looked at or listened to, show with \
show_result, and do not only say where it is: the one that matters, not each file you wrote.`;

/** In the talk a picture stands as it is, and is in the log. A larger one, or one that is no photo or drawing, has a card. */
const MOST_PICTURE = 4 * 1024 * 1024;
const DRAWN = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const HOW =
  "The person has it in the conversation, and a press opens it. On a wide screen it also comes up beside it when your " +
  "turn ends, unless they are at something else there: do not say that it is open";

/**
 * Puts what the agent made into the conversation: `OwnCalls` takes it from what the tool gives. `folder`: where the agent
 * works.
 */
export function showTool(folder: string): OwnTool {
  return define({
    name: SHOW_RESULT,
    title: "Show a result",
    description:
      "Shows the person a file or a web page in the conversation: a picture as it is, anything else as a card that " +
      "opens it. Not for a page you wrote as a file: serve that at localhost and give its url.",
    reads: true,
    input: z.object({
      file: z.string().min(1).optional().describe("Its path: a picture, a video, a sound or a text"),
      url: z
        .url({ protocol: /^https?$/ })
        .max(4000)
        .optional()
        .describe("Of a web page, also one at localhost of this computer"),
      title: words(80).optional().describe("What it is, in a few words of the person's language"),
    }),
    run: async ({ file, url, title }) => {
      if ((file === undefined) === (url === undefined)) throw new Error("Give either a file or a url");
      if (url !== undefined) return [{ type: "resource_link", uri: url, name: title ?? new URL(url).host }, said(HOW)];
      const path = resolve(folder, plainPath(file!).replace(/^~(?=\/)/, homedir()));
      if (isElsewhere(path)) throw new Error("This is on another computer. Copy it here first");
      if (/\.x?html?$/i.test(path))
        throw new Error("The person would see its code. Serve it at localhost and give the url");
      const found = (await readFile(path))!;
      if (found.kind === "missing") throw new Error(`There is no file ${path}`);
      // The person's page plays a large video or sound in parts.
      const plays = found.kind === "media" || (found.kind === "other" && found.why === "size" && !!mediaType(path));
      if (found.kind === "other" && !plays)
        throw new Error(
          found.why === "size"
            ? "It is too large to be shown: 16 MB for a picture. Make a smaller one"
            : "Veynode cannot show this kind of file. Tell the person where it is",
        );
      if (found.kind === "picture" && DRAWN.includes(found.mimeType) && found.data.length <= (MOST_PICTURE * 4) / 3)
        return [{ type: "image", data: found.data, mimeType: found.mimeType }, said("The person sees it")];
      const size = plays && "bytes" in found ? found.bytes : undefined;
      return [
        {
          type: "resource_link",
          uri: pathToFileURL(path).href,
          name: basename(path),
          ...(title !== undefined && { title }),
          ...(size !== undefined && { size }),
        },
        said(HOW),
      ];
    },
  });
}

const said = (text: string) => ({ type: "text" as const, text });
