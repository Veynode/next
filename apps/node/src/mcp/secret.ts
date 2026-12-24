import type { SecretAsk, SecretPlace } from "@veynode/protocol";
import { z } from "zod";

import { envFileIn, setInEnvFile } from "../bench/env-file";
import type { Terminals } from "../bench/terminals";
import { define, type OwnTool, plainLine } from "./tool";

export const ASK_SECRET = "ask_secret";

/** The one place a secret goes to, which is settled before the person is asked for it. */
export type SecretTarget = {
  place: SecretPlace;
  /** Puts it there, once. Says where it is then, as the person would, or fails with why it is not there. */
  put: (secret: string, signal: AbortSignal) => Promise<string>;
};

/** What a session has for that. `field`: a field on the screen, by its ref. */
export type SecretPlaces = {
  folder: string;
  terminals: Pick<Terminals, "asks" | "enter" | "enterInto" | "mustTakeSecrets">;
  titleOf: (tabId: string) => string;
  field?: ((ref: string) => Promise<SecretTarget>) | undefined;
};

/** The agent says where a secret goes and never gets it: neither the secret nor something that stands for it. */
export function askSecretTool(
  places: SecretPlaces,
  ask: (secret: Omit<SecretAsk, "place">, target: SecretTarget) => void,
): OwnTool {
  return define({
    name: ASK_SECRET,
    title: "Ask the person for a secret",
    description:
      "Asks the person for a password, a key or a token that you need and do not get to see. They write it into a card in " +
      "the conversation, which says where it goes, and Veynode puts it there, once. Say one place: `tab`, `command`, " +
      "`ref`, or `file` with `variable`. It does not wait for them. End your turn after it: their next message says " +
      "whether it is there.",
    reads: false,
    input: z.object({
      what: plainLine(100).describe("What it is, in a few words: Password of the test database"),
      reason: plainLine(300).describe(
        "What for, in up to eight words: To run the migration. The card itself says where it goes",
      ),
      tab: z.string().optional().describe("A terminal tab where something waits for it now, from list_tabs"),
      command: plainLine(1000)
        .optional()
        .describe(
          "One line that asks for it without showing it, such as sudo or ssh. It is started in a new terminal once they " +
            "have given it. Put all in it that needs the password: it is not remembered for your own commands",
        ),
      ref: z
        .string()
        .optional()
        .describe(
          "A field on the screen of this computer that hides what is in it, from computer_look. It takes the place of what " +
            "is there",
        ),
      file: plainLine(500)
        .optional()
        .describe("A file of settings in your folder that Git ignores, such as .env. Do not read it afterwards"),
      variable: z
        .string()
        .regex(/^[A-Za-z_][A-Za-z0-9_]{0,99}$/)
        .optional()
        .describe("The name it gets in that file: DATABASE_PASSWORD"),
    }),
    run: async ({ what, reason, ...where }) => {
      ask({ what, reason }, await targetOf(where, places));
      const asked = "The person is asked now. End your turn: you go on by yourself when they have answered";
      const isTyped = where.tab !== undefined || where.command !== undefined;
      return isTyped ? `${asked}. Then read_terminal has what came of it, and list_tabs the id of the tab` : asked;
    },
  });
}

type Where = Partial<Record<"tab" | "command" | "ref" | "file" | "variable", string | undefined>>;

function targetOf({ tab, command, ref, file, variable }: Where, places: SecretPlaces): Promise<SecretTarget> {
  if ([tab, command, ref, file].filter((one) => one !== undefined).length !== 1)
    throw new Error("Say one place: tab, command, ref, or file with variable");
  if ((file === undefined) !== (variable === undefined)) throw new Error("A file needs the variable, and only a file");
  if (tab !== undefined) return waitingIn(tab, places);
  if (command !== undefined) return startedWith(command, places);
  if (file !== undefined) return writtenTo(file, variable!, places);
  if (!places.field) throw new Error("You cannot use the screen of this computer. Say another place");
  return places.field(ref!);
}

async function waitingIn(tabId: string, { terminals, titleOf }: SecretPlaces): Promise<SecretTarget> {
  const title = titleOf(tabId);
  const asked = await terminals.asks(tabId);
  if (!asked) throw new Error("Nothing in this terminal waits for something it does not show");
  return {
    place: { kind: "terminal", tabId, title, asks: asked.lines },
    put: async (secret) => {
      await terminals.enter(tabId, secret, asked.askedAt);
      return `It is typed into ${title}`;
    },
  };
}

async function startedWith(command: string, { terminals, titleOf }: SecretPlaces): Promise<SecretTarget> {
  // Now, not when the person has given it.
  await terminals.mustTakeSecrets();
  return {
    place: { kind: "command", command },
    put: async (secret, signal) => {
      const tabId = await terminals.enterInto(command, secret, signal);
      return `The command is started in ${titleOf(tabId)}, and it is typed in there`;
    },
  };
}

async function writtenTo(file: string, name: string, { folder }: SecretPlaces): Promise<SecretTarget> {
  const path = await envFileIn(folder, file);
  return {
    place: { kind: "file", path, name },
    put: async (secret) => {
      await setInEnvFile(folder, path, name, secret);
      return `It is in ${path} as ${name}`;
    },
  };
}
