import {
  ACCENTS,
  type Appearance,
  type AskCard,
  type LaterPrompt,
  repeatText,
  type ScheduledConfig,
  type Repeat,
  scheduledConfig,
  type ScheduledTask,
  type Params,
  type Session,
  settings,
  THEMES,
  YOURS_ENGINE,
} from "@veynode/protocol";
import { beginning } from "@veynode/protocol/printed";
import { aboutChat, wordsIn } from "@veynode/protocol/search";
import { z } from "zod";

import type { WebPages } from "../bench/web/pages";
import type { ConfigStore } from "../store/config";
import type { Ask, Consent } from "./consent";
import { plainError, plainTarget } from "./plain-target";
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
    pin(id: string, pinned: boolean): void;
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
    isInstalling(id: string): boolean;
    install(id: string): Promise<void>;
  };
  web: Pick<WebPages, "engines">;
  /** What agents do at set times. */
  scheduled: {
    all(): ScheduledTask[];
    set(config: ScheduledConfig, id?: string): string;
    remove(id: string): void;
    pause(id: string, paused: boolean): void;
    run(id: string): void;
    /** All that was said last in a run. */
    resultOf(id: string, run: string): string | null;
  };
  /** The agent that asks, and the folder it works in, if somebody chose one. */
  here: { agent: string; folder: string | undefined };
  consent: Consent;
  ask: Ask;
};

/** Each is a question to the person itself. */
export const DELETE_CHATS = "delete_chats";
export const INSTALL_AGENT = "install_agent";
export const SEND_LATER = "send_later";
export const SCHEDULE = "schedule_task";

const MOST_CHATS = 200;
/** The person reads all of their titles before they say yes. */
const MOST_DELETED = 20;
const MOST_FOUND = 10;
const MOST_WAITING = 20;
const MOST_MINUTES = 366 * 24 * 60;
/** An agent gives up a call after a minute, in which the person is asked too. */
const INSTALL_MS = 50_000;

export const HOUSE_INSTRUCTIONS = `You can look after Veynode itself when the person asks for it, instead of saying \
where to click: their chats (list_chats and others), its settings (change_settings), its Marketplace \
(install_app, install_agent), what runs and the page Tabs (list_running, move_tab), what comes later in this chat \
(send_later), and what again and again (schedule_task).`;

const ONLY_THEIRS =
  "Only the person: the account, its devices and " +
  "passkeys (Settings, Account); signing in to an agent (Settings, Agents) or an MCP server (sign_in_server asks them), the keys of one, and " +
  "whether agents on their other computers may use it (Settings, MCP servers)";

/** `own`: the chat the agent is in. */
export function houseTools(house: House, own: string): OwnTool[] {
  return [
    listChats(house, own),
    renameChat(house),
    pinChats(house),
    archiveChats(house),
    deleteChats(house, own),
    sendLater(house),
    scheduleTask(house),
    readSettings(house),
    changeSettings(house),
    installAgent(house),
  ];
}

/** Those a person sees in their list. A side chat is in a tab of another. */
const inList = ({ chats }: House): Session[] =>
  chats.list().filter(({ parentSessionId, run }) => parentSessionId === undefined && !run);

function listChats(house: House, own: string): OwnTool {
  return define({
    name: "list_chats",
    title: "List chats",
    description:
      "The person's chats and terminals on this computer, the last used first, with what was said last in each. The " +
      "archived ones only with `archived`. The person keeps those that are `pinned` at the top of their list.",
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
      const wanted = wordsIn(query);
      const before = Date.now() - days * 24 * 3600_000;
      const found = inList(house)
        .filter((chat) => (chat.archivedAt !== undefined) === archived && chat.updatedAt <= before)
        .filter((chat) => {
          // The whole folder, as this tool gives it.
          const about = aboutChat(chat, chat.cwd);
          return wanted.every((word) => about.includes(word));
        })
        .toSorted((a, b) => b.updatedAt - a.updatedAt);
      const chats = found
        .slice(0, limit)
        .map(({ id, title, agent, cwd, noFolder, status, updatedAt, said, takeover, startedBy, pinnedAt }) => ({
          ...{ id, title, agent: agent ?? "terminal", folder: noFolder ? undefined : cwd },
          ...{ status: takeover ? "waiting" : status, used: new Date(updatedAt).toISOString() },
          ...{ said: said && beginning(said, 120), started_by: startedBy, this_one: id === own || undefined },
          pinned: pinnedAt !== undefined || undefined,
        }));
      return JSON.stringify({ chats, more: found.length - chats.length || undefined });
    },
  });
}

const ids = z.array(z.string()).min(1).describe("Their ids, from list_chats");

/** Those with these ids. One that is not there, and nothing is changed. */
function chatsOf(house: House, wanted: string[]): Session[] {
  const all = new Map(inList(house).map((chat) => [chat.id, chat]));
  return [...new Set(wanted)].map((id) => {
    const chat = all.get(id);
    if (!chat) throw new Error(`There is no chat ${id}. list_chats has those there are. Nothing was changed`);
    return chat;
  });
}

/** One that fails leaves the others. For how many it was done, and why not for the rest. */
function forEach(chats: Session[], does: (chat: Session) => void): string {
  const failed: string[] = [];
  for (const chat of chats)
    try {
      does(chat);
    } catch (error) {
      failed.push(`“${chat.title}” (${chat.id}): ${(error as Error).message}`);
    }
  if (failed.length === chats.length) throw new Error(failed.join("\n"));
  return [`Done for ${chats.length - failed.length} of ${chats.length}`, ...failed].join("\n");
}

function renameChat(house: House): OwnTool {
  return define({
    name: "rename_chat",
    title: "Rename a chat",
    description: "Gives a chat another title in the person's list.",
    reads: false,
    input: z.object({ chat: z.string().describe("Its id, from list_chats"), title: words(200) }),
    run: ({ chat, title }) => forEach(chatsOf(house, [chat]), ({ id }) => house.chats.rename(id, title)),
  });
}

function pinChats(house: House): OwnTool {
  return define({
    name: "pin_chats",
    title: "Pin chats",
    description: "Keeps chats at the top of the person's list, or no longer.",
    reads: false,
    input: z.object({ chats: ids.max(MOST_CHATS), pinned: z.boolean().default(true) }),
    run: ({ chats, pinned }) => forEach(chatsOf(house, chats), ({ id }) => house.chats.pin(id, pinned)),
  });
}

function archiveChats(house: House): OwnTool {
  return define({
    name: "archive_chats",
    title: "Archive chats",
    description:
      "Archives chats, or takes them back from there. Their tabs are closed and come back with them, but what runs in " +
      "their terminals ends. A chat comes back by itself when something happens in it. One that works or waits for " +
      "the person cannot be archived, and so not this one; neither can a terminal.",
    reads: false,
    input: z.object({
      chats: ids.max(MOST_CHATS),
      archived: z.boolean().default(true).describe("false: takes them back"),
    }),
    run: ({ chats, archived }) =>
      forEach(chatsOf(house, chats), ({ id, agent }) => {
        if (agent === undefined) throw new Error("A terminal cannot be archived");
        house.chats.archive(id, archived);
      }),
  });
}

function deleteChats(house: House, own: string): OwnTool {
  const { chats, consent, ask } = house;
  return define({
    name: DELETE_CHATS,
    title: "Delete chats",
    description:
      "Deletes chats, after the person said yes. What their agents keep themselves stays. Prefer archive_chats, by which " +
      "nothing is lost.",
    reads: false,
    destroys: true,
    input: z.object({
      chats: ids.max(MOST_DELETED, `Delete up to ${MOST_DELETED} at once, so that the person can read which`),
    }),
    run: async ({ chats: wanted }) => {
      const asked = chatsOf(house, wanted);
      for (const chat of asked) mustBeIdle(chat, own);
      await consent.get(ask, {
        id: `delete ${asked
          .map(({ id }) => id)
          .toSorted()
          .join(" ")}`,
        title: asked.length === 1 ? `Delete ${titleOf(asked[0]!)}` : `Delete ${asked.length} chats`,
        text: `${asked.length === 1 ? "" : `${asked.map(titleOf).join(", ")}. `}Veynode forgets them, and anything running in them stops. Their agents may keep their own copies.`,
        once: "always",
        yes: "Delete",
        card: {
          about: "chat",
          line: "Gone for good",
          ends: true,
          ...(asked.length > 1 && { open: true as const }),
        },
      });
      return forEach(asked, (chat) => {
        // The person may have gone on in it before they answered.
        mustBeIdle(chats.list().find(({ id }) => id === chat.id) ?? chat, own);
        chats.remove(chat.id);
      });
    },
  });
}

const titleOf = ({ title }: Session): string => `“${title || "Untitled"}”`;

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
          bypassed: true,
          yes: "Take back",
          card: { about: "later", line: "It waits in this chat", open: true },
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
        bypassed: true,
        yes: "Send later",
        card: { about: "later", line: "In this chat, as if you wrote it then", open: true },
      });
      later.add(message, due);
      return `It waits until ${whenIs(due)}`;
    },
  });
}

const DAY_NAMES = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const CHANGES = {
  never: "It only reads",
  ask: "It asks before it changes something",
  allowed: "It may change things without asking",
};

function scheduleTask({ scheduled, agents, here, consent, ask }: House): OwnTool {
  return define({
    name: SCHEDULE,
    title: "Schedule a task",
    description:
      "Sets up a task that an agent does by itself at set times, each time in a new chat: a brief in the morning, a look " +
      "at the tests every night. The person is asked, and finds it in Scheduled, where they can change it and read what " +
      "came of it. They hear when there is something to tell. With `change` it changes one that is there, which keeps its " +
      "results, and with `remove` it deletes one with them. `pause`, `resume` and `run` one that is there, or read its last `result`. With nothing given it says which there are. For something that goes on in this conversation there is send_later.",
    reads: false,
    destroys: true,
    input: z.object({
      task: words(20_000)
        .optional()
        .describe(
          "What to do each time, in a few sentences as the person would write it: they read it before they say yes. " +
            "The agent that does it knows nothing of this conversation, but it is as able as you: name what it could " +
            "not find out, not how to work or to report",
        ),
      name: words(100).optional().describe("A few words: Morning brief"),
      repeat: z.enum(["once", "hourly", "daily", "weekdays", "weekly"]).optional().describe("Without it daily"),
      time: z
        .string()
        .optional()
        .describe("In the time of this computer: 09:00. Without it 09:00. For hourly the minute counts: 00:15"),
      day: z.enum(DAY_NAMES).optional().describe("For weekly"),
      date: z.string().optional().describe("For once: 2026-01-31"),
      folder: z.string().optional().describe("The whole path. Without it the folder of this chat"),
      agent: z.string().optional().describe("Its id, from read_settings. Without it the one you are"),
      changes: z
        .enum(["never", "ask", "allowed"])
        .optional()
        .describe(
          "What it may change: nothing, after asking the person, or all it needs. Without it ask. never is best for what only tells",
        ),
      change: z.string().optional().describe("The id of one to change. What is not given stays as it is"),
      remove: z.string().optional().describe("The id of one to delete"),
      pause: z.string().optional().describe("The id of one that is not to run until it is resumed"),
      resume: z.string().optional().describe("The id of a paused one"),
      run: z.string().optional().describe("The id of one to run now"),
      result: z.string().optional().describe("The id of one whose last result you want to read"),
    }),
    run: async ({ task, name, folder, agent, changes, change, remove, pause, resume, run, result, ...time }) => {
      const doing = [change, remove, pause, resume, run, result].filter((one) => one !== undefined);
      if (doing.length > 1) throw new Error("One thing at a time: change, remove, pause, resume, run or result");
      const other = pause ?? resume ?? run ?? result;
      if (other !== undefined) {
        const one = scheduled.all().find(({ id }) => id === other);
        if (!one) throw new Error("There is no task with this id");
        if (result !== undefined) {
          const last = one.runs.find(({ state }) => state !== "running");
          return last
            ? `${whenIs(last.at)}, ${last.state}:\n\n${scheduled.resultOf(other, last.id) ?? ""}`
            : "It has not run yet";
        }
        if (pause !== undefined) {
          scheduled.pause(other, true);
          return "Paused";
        }
        await consent.get(ask, {
          id: `${run === undefined ? "resume" : "run"} ${other}`,
          title: `${run === undefined ? "Resume" : "Run"} ${one.name}`,
          text: `${run === undefined ? `${CHANGES[one.changes]}.\n\n` : ""}${one.text}`,
          once: "always",
          bypassed: true,
          yes: run === undefined ? "Resume" : "Run",
          card: { about: "task", line: run === undefined ? repeatText(one.when) : CHANGES[one.changes] },
        });
        if (run === undefined) scheduled.pause(other, false);
        else scheduled.run(other);
        return run === undefined ? "It runs at its times again" : "It has begun. The person finds it in Scheduled";
      }
      if (remove !== undefined) {
        const one = scheduled.all().find(({ id }) => id === remove);
        if (!one) throw new Error("There is no task with this id");
        await consent.get(ask, {
          id: `unschedule ${remove}`,
          title: `Delete the task ${one.name}`,
          text: `${repeatText(one.when)}:\n\n${one.text}`,
          once: "always",
          bypassed: true,
          yes: "Delete",
          card: { about: "task", line: "What came of it so far goes with it", ends: true },
        });
        scheduled.remove(remove);
        return "Deleted";
      }
      const before = scheduled.all().find(({ id }) => id === change);
      if (change !== undefined && !before) throw new Error("There is no task with this id");
      const isAnyGiven = [task, name, folder, agent, changes, ...Object.values(time)].some((one) => one !== undefined);
      if (!isAnyGiven)
        return JSON.stringify({
          now: whenIs(Date.now()),
          tasks: scheduled
            .all()
            .map(({ id, name: called, when, text, next, paused, agent: by, cwd, changes: may, runs }) => ({
              ...{ id, name: called, when: repeatText(when), task: text, agent: by, folder: cwd, changes: may },
              ...{ next: next && whenIs(next), paused: paused !== undefined || undefined, last: runs[0]?.said },
            })),
        });
      const text = task ?? before?.text;
      const called = name ?? before?.name;
      if (text === undefined || called === undefined) throw new Error("Give it a `task` and a `name`");
      const by = agent ?? before?.agent ?? here.agent;
      const agentName = agents.installed().find(({ id }) => id === by)?.name;
      if (agentName === undefined) throw new Error(`There is no agent ${by} here. read_settings has those there are`);
      const cwd = folder ?? (before ? before.cwd : here.folder);
      const may = changes ?? before?.changes ?? "ask";
      const isSameTime = before && Object.values(time).every((one) => one === undefined);
      const config = scheduledConfig.parse({
        ...{ name: called, text, agent: by, changes: may, ...(cwd !== undefined && { cwd }) },
        zone: isSameTime ? before.zone : Intl.DateTimeFormat().resolvedOptions().timeZone,
        when: isSameTime ? before.when : repeatOf(time, before?.when),
      });
      const when = repeatText(config.when);
      await consent.get(ask, {
        id: `schedule ${change ?? ""} ${JSON.stringify(config)}`,
        title: before ? `Change the task ${before.name}` : `Schedule ${called}`,
        text:
          (before && called !== before.name ? `Its new name is ${called}. ` : "") +
          `${when}, with ${agentName}${cwd === undefined ? "" : ` in ${cwd}`}. ${CHANGES[may]}.\n\n${text}`,
        once: "always",
        bypassed: true,
        yes: before ? "Change" : "Schedule",
        card: { about: "task", line: when, open: true },
      });
      const id = scheduled.set(config, change);
      const next = scheduled.all().find((one) => one.id === id)?.next;
      const first = next === undefined ? "" : `. The ${before ? "next" : "first"} time: ${whenIs(next)}`;
      return `${before ? "Changed" : "It is in Scheduled"}, ${when}${first}`;
    },
  });
}

const EVERY = { daily: [1, 2, 3, 4, 5, 6, 7], weekdays: [1, 2, 3, 4, 5] };

type Said = Partial<Record<"repeat" | "time" | "day" | "date", string | undefined>>;

/** What an agent says of the time, and where it says nothing, what `before` was. scheduledConfig checks it. */
function repeatOf({ repeat, time, day, date }: Said, before?: Repeat) {
  const old = before?.kind === "hourly" ? `00:${String(before.minute).padStart(2, "0")}` : before?.time;
  const at = time ?? old ?? "09:00";
  const kind = repeat ?? (day ? "weekly" : date ? "once" : (before?.kind ?? "daily"));
  if (kind === "once") return { kind, date: date ?? (before?.kind === "once" ? before.date : ""), time: at };
  if (kind === "hourly") return { kind, minute: Number(at.split(":")[1]) };
  const days = before?.kind === "daily" ? before.days : undefined;
  // On other days than it was only when that is said.
  if (repeat === undefined && !day) return { kind: "daily", days: days ?? EVERY.daily, time: at };
  if (kind === "daily" || kind === "weekdays") return { kind: "daily", days: EVERY[kind], time: at };
  const named = day ? [DAY_NAMES.findIndex((one) => one === day) + 1] : days?.length === 1 ? days : [1];
  return { kind: "daily", days: named, time: at };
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
    description:
      "Veynode's settings on this computer, its MCP servers and agents, what each can be set to, and what only the person can do.",
    reads: true,
    input: z.object({}),
    run: () => {
      const {
        terminal,
        computerUse,
        windowShots,
        autoUpdate,
        preventSleep,
        syncChats,
        syncSince,
        git,
        web: chosen,
        name,
        problem,
      } = config.get();
      const { found, own } = web.engines;
      return JSON.stringify({
        ...{
          name,
          terminal,
          computerUse,
          windowShots,
          autoUpdate,
          preventSleep,
          syncChats,
          syncSince,
          git,
          web: chosen,
          problem,
        },
        engines: [
          { id: "auto", is: "Veynode's own browser when it is installed, or else an empty one of those here" },
          ...(own.isInstalled ? [{ id: "electron", is: "Veynode's own browser" }] : []),
          ...found.map((one) => ({ id: YOURS_ENGINE + one.id, is: `${one.name}, with the person's own sign-ins` })),
        ],
        servers: servers.list().map(({ name: called, target, switchedOff, shared, status, error }) => ({
          ...{ name: called, target: plainTarget(target), on: !switchedOff, status },
          openToOtherComputers: shared,
          error: error && plainError(error, target),
        })),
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
  windowShots: z
    .boolean()
    .optional()
    .describe(
      "Whether both Command keys, or both Ctrl keys on Windows and Linux with X11, send the window in front to a chat while Veynode's window is open",
    ),
  autoUpdate: z
    .boolean()
    .optional()
    .describe("Whether Veynode changes to a new version by itself while nobody uses it"),
  preventSleep: settings.shape.preventSleep
    .optional()
    .describe(
      "While what this computer does not fall asleep by itself. working: while agents work. waiting: also while a " +
        "question waits for the person, and before what is due soon. always: as long as Veynode runs",
    ),
  syncChats: z
    .boolean()
    .optional()
    .describe("Whether all sessions of the agents on this computer are chats here, also those begun in a terminal"),
  syncSince: settings.shape.syncSince
    .optional()
    .describe("Of these only the ones used in the last 7 or 30 days, or all"),
  git: z.boolean().optional().describe("Whether the Git App that comes with Veynode is used"),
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
      const isShared = (name: string) => servers.list().some((one) => one.name === name && one.shared);
      const more = widened(config.get(), wanted, turned, isShared);
      if (more.length > 0)
        await consent.get(ask, {
          id: `settings ${more.join("\n")}`,
          title: "Change Veynode's settings",
          text: `${more.join(". ")}.`,
          once: "always",
          yes: "Change",
          card: { about: "settings", line: "It gives agents more than they have", open: true },
        });
      // They may have set something themselves before they answered.
      if (widened(config.get(), wanted, turned, isShared).some((one) => !more.includes(one)))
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
  isShared: (server: string) => boolean,
): string[] {
  const opened = closedToAgents ? now.web.closedToAgents.filter((site) => !closedToAgents.includes(site)) : [];
  return [
    ...(computerUse && !now.computerUse ? ["Let agents ask to use the apps of this computer"] : []),
    ...(engine?.startsWith(YOURS_ENGINE) && engine !== now.web.engine
      ? [`Show web pages in your own browser (${engine.slice(YOURS_ENGINE.length)}), where you are signed in`]
      : []),
    ...(opened.length > 0 ? [`Let agents ask to see ${opened.join(", ")} again`] : []),
    ...turned.flatMap(([name, on]) =>
      on
        ? [
            `Switch on the MCP server ${name} for all agents${isShared(name) ? ", also those on your other computers" : ""}`,
          ]
        : [],
    ),
  ];
}

function installAgent({ agents, consent, ask }: House): OwnTool {
  return define({
    name: INSTALL_AGENT,
    title: "Install an agent",
    description:
      "Gets a coding agent from the public registry of ACP, or its newer version, after the person said yes. They can then " +
      "have chats with it. With words that are no agent's name it says which there are.",
    reads: false,
    input: z.object({ agent: words(100).describe("Its name or id, or words to look for: gemini") }),
    run: async ({ agent }) => {
      const until = Date.now() + INSTALL_MS;
      const get = async (
        { id, name }: { id: string; name: string },
        asks: string,
        what: string,
        words: string,
        card: Pick<AskCard, "line" | "command">,
      ) => {
        if (!agents.isInstalling(id))
          await consent.get(ask, {
            ...{ id: asks, title: `${what} ${name}`, text: words, once: "always" as const },
            ...{ yes: what, card: { about: "agent" as const, ...card } },
          });
        const doing = agents.install(id);
        // Nobody may be waiting for it any more.
        doing.catch(() => {});
        const late = Promise.withResolvers<"late">();
        const timer = setTimeout(() => late.resolve("late"), Math.max(until - Date.now(), 0));
        const how = await Promise.race([doing, late.promise]).finally(() => clearTimeout(timer));
        if (how === "late") return `${name} is still on its way. Call this again to wait for it`;
        return `${name} is installed. The person chooses it in a new chat; if it wants a sign-in, that is in Settings, Agents`;
      };
      const text = agent.toLowerCase();
      const isIt = ({ id, name }: { id: string; name: string }) =>
        id.toLowerCase() === text || name.toLowerCase() === text;
      const builtIn = agents.builtIn();
      const known = builtIn.find(isIt);
      if (known?.isHere) return `${known.name} is here already`;
      if (known?.install)
        return await get(known, `install ${known.id}`, "Install", `With the command of its maker: ${known.install}`, {
          line: "With the command of its maker",
          command: known.install,
        });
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
      const from = `${name} ${version}${by && ` by ${by}`}, from the public registry of agents. It runs on this computer as you.`;
      return await get(one, `install ${id} ${version}`, installed ? "Update" : "Install", from, {
        line: installed ? `${installed} → ${version}` : `${version}${by && ` by ${by}`}, runs as you`,
      });
    },
  });
}
