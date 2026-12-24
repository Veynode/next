import {
  ACCENTS,
  type Appearance,
  type LaterPrompt,
  type Params,
  type Session,
  settings,
  THEMES,
  YOURS_ENGINE,
} from "@veynode/protocol";
import { z } from "zod";

import type { WebPages } from "../bench/web/pages";
import type { ConfigStore } from "../store/config";
import type { Ask, Consent } from "./consent";
import type { McpServers } from "./servers";
import { define, type OwnTool, words } from "./tool";

/** An agent of the public registry, as far as it matters here. */
type Offered = {
  id: string;
  name: string;
  by: string;
  version: string;
  installed?: string | undefined;
  canInstall: boolean;
};

/** An agent that Veynode knows by itself. `install`: the command that gets it. */
type BuiltIn = { id: string; name: string; isHere: boolean; install?: string | undefined };

/** What there is in Veynode on this computer that the person sets and tidies up, and an agent can for them. */
export type House = {
  chats: {
    list(): Session[];
    archive(id: string, archived: boolean): void;
    rename(id: string, title: string): void;
    remove(id: string): void;
  };
  /** What waits for its time in the chat the agent is in. */
  later: { all(): LaterPrompt[]; add(text: string, at: number): void; take(id: string): boolean };
  /** Changes how Veynode looks on the devices that show this chat. How many there are. */
  appear: (appearance: Appearance) => number;
  config: Pick<ConfigStore, "get" | "set">;
  servers: Pick<McpServers, "list" | "switch">;
  agents: {
    installed(): { id: string; name: string }[];
    builtIn(): BuiltIn[];
    store(): Promise<Offered[]>;
    install(id: string): Promise<void>;
  };
  web: Pick<WebPages, "engines">;
  consent: Consent;
  ask: Ask;
};

/** Each is a question to the person itself. */
export const INSTALL_AGENT = "install_agent";
export const SEND_LATER = "send_later";

const MOST_CHATS = 200;
/** The person reads all of their titles before they say yes. */
const MOST_DELETED = 20;
const MOST_FOUND = 10;
const MOST_WAITING = 20;
const MOST_MINUTES = 366 * 24 * 60;
/** An agent gives up a call after a minute, in which the person is asked too. */
const INSTALL_MS = 50_000;

export const HOUSE_INSTRUCTIONS = `You can also look after Veynode itself, when the person asks for it: list_chats and \
change_chats for their chats (archive, rename, delete), read_chat for what was said in one, \
send_later for what is to be done at a time, read_settings and change_settings for its settings, and \
install_agent for other coding agents. Do it for them instead of saying where to click. What only they can do stands in \
read_settings.`;

const ONLY_THEIRS =
  "Only the person: the account, its devices and " +
  "passkeys (Settings, Account); signing in to an agent (Settings, Agents) or an MCP server, and the keys of one " +
  "(Settings, MCP servers)";

/** `own`: the chat the agent is in. */
export function houseTools(house: House, own: string): OwnTool[] {
  return [
    listChats(house, own),
    changeChats(house, own),
    sendLater(house),
    readSettings(house),
    changeSettings(house),
    installAgent(house),
  ];
}

/** Those a person sees in their list. A side chat is in a tab of another. */
const inList = ({ chats }: House): Session[] =>
  chats.list().filter(({ parentSessionId }) => parentSessionId === undefined);

function listChats(house: House, own: string): OwnTool {
  return define({
    name: "list_chats",
    title: "List chats",
    description:
      "The person's chats and terminals on this computer, the last used first, with what was said last in each. The " +
      "archived ones only with `archived`.",
    reads: true,
    input: z.object({
      words: z
        .string()
        .max(200)
        .default("")
        .describe("Only those with all of these words in the title, folder or agent"),
      archived: z.boolean().default(false),
      unused_days: z.number().min(0).optional().describe("Only those nobody used for so many days"),
      limit: z.number().int().min(1).max(MOST_CHATS).default(50),
    }),
    run: ({ words: query, archived, unused_days: days = 0, limit }) => {
      const wanted = query.toLowerCase().split(/\s+/).filter(Boolean);
      const before = Date.now() - days * 24 * 3600_000;
      const found = inList(house)
        .filter((chat) => (chat.archivedAt !== undefined) === archived && chat.updatedAt <= before)
        .filter(({ title, cwd, agent = "terminal" }) => {
          const text = `${title}\n${cwd}\n${agent}`.toLowerCase();
          return wanted.every((word) => text.includes(word));
        })
        .toSorted((a, b) => b.updatedAt - a.updatedAt);
      const chats = found
        .slice(0, limit)
        .map(({ id, title, agent, cwd, noFolder, status, updatedAt, said, takeover }) => ({
          ...{ id, title, agent: agent ?? "terminal", folder: noFolder ? undefined : cwd },
          ...{ status: takeover ? "waiting" : status, used: new Date(updatedAt).toISOString() },
          ...{ said: said?.slice(0, 120), this_one: id === own || undefined },
        }));
      return JSON.stringify({ chats, more: found.length - chats.length || undefined });
    },
  });
}

function changeChats(house: House, own: string): OwnTool {
  const { chats, consent, ask } = house;
  return define({
    name: "change_chats",
    title: "Change chats",
    description:
      "Archives chats, takes them back from there, renames one, or deletes them, which asks the person and leaves what their agents keep themselves. Prefer to archive: nothing is lost " +
      "by it, and a chat comes back by itself when something happens in it. One that works or waits for the person " +
      "cannot be archived, and so not this one; neither can a terminal.",
    reads: false,
    destroys: true,
    input: z.object({
      do: z.enum(["archive", "unarchive", "rename", "delete"]),
      chats: z.array(z.string()).min(1).max(MOST_CHATS).describe("Their ids, from list_chats"),
      title: words(200).optional().describe("For rename: the new one"),
    }),
    run: async ({ do: what, chats: ids, title }) => {
      const all = new Map(inList(house).map((chat) => [chat.id, chat]));
      const asked = [...new Set(ids)].map((id) => {
        const chat = all.get(id);
        if (!chat) throw new Error(`There is no chat ${id}. list_chats has those there are. Nothing was changed`);
        return chat;
      });
      if (what === "rename" && (title === undefined || asked.length > 1))
        throw new Error("Give one chat, and its new `title`");
      if (what === "delete") {
        if (asked.length > MOST_DELETED)
          throw new Error(`Delete up to ${MOST_DELETED} at once, so that the person can read which`);
        for (const chat of asked) mustBeIdle(chat, own);
        await consent.get(ask, {
          id: `delete ${asked
            .map(({ id }) => id)
            .toSorted()
            .join(" ")}`,
          title: asked.length === 1 ? "Delete a chat" : `Delete ${asked.length} chats`,
          text: `${asked.map((chat) => `“${chat.title || "Untitled"}”`).join(", ")}. Veynode forgets them, and anything running in them stops. Their agents may keep their own copies.`,
          once: "always",
        });
      }
      const failed: string[] = [];
      for (const chat of asked)
        try {
          if (what === "rename") chats.rename(chat.id, title!);
          else if (what === "delete") {
            // The person may have gone on in it before they answered.
            mustBeIdle(chats.list().find(({ id }) => id === chat.id) ?? chat, own);
            chats.remove(chat.id);
          } else if (chat.agent === undefined) throw new Error("A terminal cannot be archived");
          else chats.archive(chat.id, what === "archive");
        } catch (error) {
          failed.push(`“${chat.title}” (${chat.id}): ${(error as Error).message}`);
        }
      const done = `Done for ${asked.length - failed.length} of ${asked.length}`;
      if (failed.length === asked.length) throw new Error(failed.join("\n"));
      return [done, ...failed].join("\n");
    },
  });
}

function mustBeIdle({ id, title, status, takeover }: Session, own: string): void {
  if (id === own) throw new Error("This is the chat you are in: only the person can delete it");
  if (status !== "idle" || takeover) throw new Error(`“${title}” is at work or waits for the person`);
}

function sendLater({ later, consent, ask }: House): OwnTool {
  return define({
    name: SEND_LATER,
    title: "Send a message later",
    description:
      "Sends a message into this conversation at a time, as if the person wrote it then, and you go on with it: Go on " +
      "with the tests. Once, not again and again. It also comes when Veynode was restarted, or late when the computer slept. The person is asked, sees it waiting and " +
      "can take it back. Without `message` it says what waits, and with `cancel` it takes one back.",
    reads: false,
    input: z.object({
      message: words(10_000).optional(),
      at: z.string().optional().describe("When, in the time of this computer: 2026-01-31T09:00"),
      in_minutes: z.number().min(1).max(MOST_MINUTES).optional().describe("Or so long from now"),
      cancel: z.string().optional().describe("The id of one that waits"),
    }),
    run: async ({ message, at, in_minutes: minutes, cancel }) => {
      if (cancel !== undefined) {
        const one = later.all().find(({ id }) => id === cancel);
        if (!one) throw new Error("Nothing with this id waits");
        await consent.get(ask, {
          id: `take back ${cancel}`,
          title: `Do not send this ${whenIs(one.at)}`,
          text: textOf(one),
          once: "always",
        });
        later.take(cancel);
        return "Taken back";
      }
      const now = `It is ${whenIs(Date.now())} now`;
      if (message === undefined) {
        const waiting = later.all().map((one) => ({ id: one.id, at: whenIs(one.at), message: textOf(one) }));
        return `${now}. Waiting: ${JSON.stringify(waiting)}`;
      }
      if ((at === undefined) === (minutes === undefined)) throw new Error(`Give \`at\` or \`in_minutes\`. ${now}`);
      // A day alone would be midnight in Greenwich.
      const due =
        at === undefined
          ? Math.ceil(Date.now() / 60_000 + minutes!) * 60_000
          : /T\d/.test(at)
            ? Date.parse(at)
            : Number.NaN;
      if (Number.isNaN(due)) throw new Error(`${at} is no time like 2026-01-31T09:00. ${now}`);
      if (due <= Date.now() || due > Date.now() + MOST_MINUTES * 60_000)
        throw new Error(`${whenIs(due)} is over, or more than a year away. ${now}`);
      if (later.all().length >= MOST_WAITING) throw new Error("Enough waits here already. Take one back first");
      await consent.get(ask, {
        // Asked again a minute later it is the same.
        id: `later ${at ?? minutes} ${message}`,
        title: `Send this ${whenIs(due)}`,
        text: message,
        once: "always",
      });
      later.add(message, due);
      return `It waits until ${whenIs(due)}`;
    },
  });
}

const textOf = ({ content }: LaterPrompt): string =>
  content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n") || "Only files";

/** For the agent and the person, in the time of this computer. */
const whenIs = (at: number): string =>
  new Date(at).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

function readSettings({ config, servers, agents, web }: House): OwnTool {
  return define({
    name: "read_settings",
    title: "Read the settings",
    description: "Veynode's settings on this computer, its MCP servers and agents, and what each can be set to.",
    reads: true,
    input: z.object({}),
    run: () => {
      const { terminal, computerUse, autoUpdate, web: chosen, name, problem } = config.get();
      const { found, own } = web.engines;
      return JSON.stringify({
        ...{ name, terminal, computerUse, autoUpdate, web: chosen, problem },
        engines: [
          { id: "auto", is: "Veynode's own browser when it is installed, or else an empty one of those here" },
          ...(own.isInstalled ? [{ id: "electron", is: "Veynode's own browser" }] : []),
          ...found.map((one) => ({ id: YOURS_ENGINE + one.id, is: `${one.name}, with the person's own sign-ins` })),
        ],
        servers: servers.list().map((server) => ({
          ...{ name: server.name, target: server.target, on: !server.switchedOff },
          ...{ status: server.status, error: server.error },
        })),
        appearance: `Of each device by itself. theme: ${THEMES.join(", ")}. color: ${ACCENTS.join(", ")}`,
        agents: agents.installed().map(({ id, name: called }) => ({ id, name: called })),
        not_here: ONLY_THEIRS,
      });
    },
  });
}

const { terminal, web } = settings.shape;
/** Strict all the way down: what it does not know would be left out, and still be called changed. */
const change = z.strictObject({
  name: settings.shape.name.unwrap().nullable().optional().describe("Of this computer. null: as its system calls it"),
  terminal: terminal.partial().strict().optional(),
  computerUse: z.boolean().optional().describe("Whether agents may ask to use this computer's apps"),
  autoUpdate: z
    .boolean()
    .optional()
    .describe("Whether Veynode changes to a new version by itself while nobody uses it"),
  web: web
    .partial()
    .strict()
    .optional()
    .describe("engine: an id of `engines`. closedToAgents: all sites whose pages agents never see, as bank.example"),
  appearance: z
    .strictObject({ theme: z.enum(THEMES).optional(), color: z.enum(ACCENTS).optional() })
    .optional()
    .describe("How Veynode looks, only on the devices that show this chat now"),
  servers: z.record(z.string(), z.boolean()).optional().describe("MCP servers to switch on or off, by name"),
});

function changeSettings({ config, servers, web: pages, consent, ask, appear }: House): OwnTool {
  return define({
    name: "change_settings",
    title: "Change the settings",
    description:
      "Changes what is named and leaves the rest, for this computer on all of the person's devices. Read them first. What lets agents do " +
      "more, such as computerUse, asks the person.",
    reads: false,
    input: change,
    run: async ({ servers: switched = {}, appearance, ...wanted }) => {
      const engine = wanted.web?.engine;
      const { found, own } = pages.engines;
      const engines = ["auto", ...(own.isInstalled ? ["electron"] : []), ...found.map(({ id }) => YOURS_ENGINE + id)];
      if (engine !== undefined && !engines.includes(engine)) throw new Error(`engine is one of ${engines.join(", ")}`);
      const known = new Map(servers.list().map((server) => [server.name, !server.switchedOff]));
      for (const name of Object.keys(switched))
        if (!known.has(name)) throw new Error(`There is no MCP server called ${name}. Nothing was changed`);
      const turned = Object.entries(switched).filter(([name, on]) => known.get(name) !== on);
      const more = widened(config.get(), wanted, turned);
      if (more.length > 0)
        await consent.get(ask, {
          id: `settings ${more.join("\n")}`,
          title: "Change Veynode's settings",
          text: `${more.join(". ")}.`,
          once: "always",
        });
      // They may have set something themselves before they answered.
      if (widened(config.get(), wanted, turned).some((one) => !more.includes(one)))
        throw new Error("The settings have changed meanwhile. Read them again");
      if (Object.keys(wanted).length > 0) config.set(wanted);
      for (const [name, on] of turned) servers.switch(name, on);
      if (appearance && appear(appearance) === 0)
        throw new Error(
          "No device shows this chat now, so how it looks was not changed. The rest was, if there was any",
        );
      return "Changed";
    },
  });
}

/** What of a change gives agents more than they have, as the person reads it. */
function widened(
  now: ReturnType<ConfigStore["get"]>,
  { computerUse, web: { engine, closedToAgents } = {} }: Params<"config/set">,
  turned: [string, boolean][],
): string[] {
  const opened = closedToAgents ? now.web.closedToAgents.filter((site) => !closedToAgents.includes(site)) : [];
  return [
    ...(computerUse && !now.computerUse ? ["Let agents ask to use the apps of this computer"] : []),
    ...(engine?.startsWith(YOURS_ENGINE) && engine !== now.web.engine
      ? [`Show web pages in your own browser (${engine.slice(YOURS_ENGINE.length)}), where you are signed in`]
      : []),
    ...(opened.length > 0 ? [`Let agents ask to see ${opened.join(", ")} again`] : []),
    ...turned.flatMap(([name, on]) => (on ? [`Switch on the MCP server ${name} for all agents`] : [])),
  ];
}

function installAgent({ agents, consent, ask }: House): OwnTool {
  /** Those that are on their way: whoever asks again waits for the same. */
  const coming = new Map<string, Promise<void>>();
  return define({
    name: INSTALL_AGENT,
    title: "Install an agent",
    description:
      "Gets a coding agent from the public registry of ACP, or its newer version, after the person said yes. They can then " +
      "have chats with it. Some come by a command of their maker's, which it then says. With words that are no agent's " +
      "name it says which there are.",
    reads: false,
    input: z.object({ agent: words(100).describe("Its name or id, or words to look for: gemini") }),
    run: async ({ agent }) => {
      const until = Date.now() + INSTALL_MS;
      const text = agent.toLowerCase();
      const isIt = ({ id, name }: { id: string; name: string }) =>
        id.toLowerCase() === text || name.toLowerCase() === text;
      const builtIn = agents.builtIn();
      const known = builtIn.find(isIt);
      if (known?.isHere) return `${known.name} is here already`;
      if (known?.install)
        return `The person installs ${known.name} themself, with the command of its maker. Give it to them with hand_over, place terminal: ${known.install}`;
      const store = await agents.store();
      const one = store.find(isIt);
      if (!one) {
        const all = [...builtIn.map((agent) => ({ ...agent, by: "" })), ...store];
        const wanted = text.split(/\s+/);
        const near = all.filter(({ id, name, by }) => {
          const whole = `${id} ${name} ${by}`.toLowerCase();
          return wanted.every((word) => whole.includes(word));
        });
        const said = (near.length > 0 ? near.slice(0, MOST_FOUND) : all).map(({ id, name }) => `${name} (${id})`);
        return `${near.length > 0 ? "Which of these" : "None is called that. There are"}: ${said.join(", ")}`;
      }
      const { id, name, by, version, installed, canInstall } = one;
      if (installed === version) return `${name} ${version} is here already`;
      if (!canInstall) throw new Error(`${name} has nothing to install for this computer`);
      if (!coming.has(id)) {
        await consent.get(ask, {
          id: `install ${id} ${version}`,
          title: `${installed ? "Update" : "Install"} ${name}`,
          text: `${name} ${version}${by && ` by ${by}`}, from the public registry of agents. It runs on this computer as you.`,
          once: "always",
        });
        const doing = agents.install(id).finally(() => coming.delete(id));
        // Nobody may be waiting for it any more.
        doing.catch(() => {});
        coming.set(id, doing);
      }
      const late = Promise.withResolvers<"late">();
      const timer = setTimeout(() => late.resolve("late"), Math.max(until - Date.now(), 0));
      const how = await Promise.race([coming.get(id), late.promise]).finally(() => clearTimeout(timer));
      if (how === "late") return `${name} is still on its way. Call this again to wait for it`;
      return `${name} is installed. The person chooses it in a new chat; if it wants a sign-in, that is in Settings, Agents`;
    },
  });
}
