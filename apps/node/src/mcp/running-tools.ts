import type { BackgroundTask, BenchTab } from "@veynode/protocol";
import { z } from "zod";

import type { Ask, Consent } from "./consent";
import { define, type OwnTool } from "./tool";

export const STOP_RUNNING = "stop_running";
export const MOVE_TAB = "move_tab";
/** What an agent calls the page Tabs, where those are that belong to no chat. */
export const TABS_PAGE = "tabs";

/** What there is beside one chat, or on the page Tabs. */
export type BesideChat = { chat: string; title: string; tasks: BackgroundTask[]; tabs: BenchTab[] };

/** What runs beside all chats of this computer. */
export type AllRunning = {
  all(): BesideChat[];
  stopTask(chat: string, task: string): Promise<void>;
  close(chat: string, tabs: string[]): void;
  send(chat: string, tab: string, to: string): Promise<string>;
};

/** `told`: a tab as agents get to know it. `own`: the chat the agent is in. */
type Needs = {
  running: AllRunning;
  told: (tab: BenchTab) => { id: string; kind: string; title?: string };
  own: string;
  consent: Consent;
  ask: Ask;
};

const CHAT = `The id of the chat, or ${TABS_PAGE} for the page Tabs`;

/** For the pages Running and Tabs. */
export function runningTools(needs: Needs): OwnTool[] {
  return [listRunning(needs), stopRunning(needs), moveTab(needs)];
}

function placeOf({ running }: Needs, chat: string): BesideChat {
  const place = running.all().find((one) => one.chat === chat);
  if (!place) throw new Error(`There is no chat ${chat}. list_running has those where something runs`);
  return place;
}

const nameOf = ({ chat, title }: BesideChat) => (chat === TABS_PAGE ? "Tabs" : `“${title || "Untitled"}”`);

function listRunning({ running, told, own }: Needs): OwnTool {
  return define({
    name: "list_running",
    title: "List what runs",
    description:
      "What runs beside all of the person's chats on this computer: background tasks and open tabs, by chat. Those on " +
      `the page Tabs, which belong to no chat, are under ${TABS_PAGE}.`,
    reads: true,
    input: z.object({}),
    run: () =>
      JSON.stringify(
        running
          .all()
          .filter(({ tasks, tabs }) => tasks.length + tabs.length > 0)
          .map(({ chat, title, tasks, tabs }) => ({
            ...{ chat, title, this_one: chat === own || undefined },
            tasks: tasks.map(({ id, title: called, kind, canStop }) => ({ id, title: called, kind, canStop })),
            tabs: tabs.map(told),
          })),
      ),
  });
}

function stopRunning(needs: Needs): OwnTool {
  const { running, told, consent, ask } = needs;
  return define({
    name: STOP_RUNNING,
    title: "Stop what runs",
    description:
      "Stops background tasks of a chat and closes tabs beside it, or on the page Tabs, after the person said yes. What " +
      "runs in a terminal ends with it.",
    reads: false,
    destroys: true,
    input: z.strictObject({
      chat: z.string().describe(CHAT),
      tasks: z.array(z.string()).max(50).default([]).describe("Their ids, from list_running"),
      tabs: z.array(z.string()).max(50).default([]).describe("Their ids, from list_running"),
    }),
    run: async ({ chat, tasks, tabs }) => {
      const place = placeOf(needs, chat);
      const ended = [...new Set(tasks)].map((id) => {
        const task = place.tasks.find((one) => one.id === id);
        if (!task) throw new Error(`There is no task ${id} there. Nothing was stopped`);
        if (!task.canStop) throw new Error(`“${task.title}” cannot be stopped from here. Nothing was stopped`);
        return task;
      });
      const closed = [...new Set(tabs)].map((id) => {
        const tab = place.tabs.find((one) => one.id === id);
        if (!tab) throw new Error(`There is no tab ${id} there. Nothing was stopped`);
        if (tab.kind === "chat") throw new Error("Only the person can close a side chat. Nothing was stopped");
        return tab;
      });
      if (ended.length + closed.length === 0) throw new Error("Give it `tasks` or `tabs`");
      const names = [
        ...ended.map(({ title }) => `Stop “${title}”`),
        ...closed.map((tab) => `Close ${told(tab).title || told(tab).kind}`),
      ];
      await consent.get(ask, {
        id: `stop ${chat} ${JSON.stringify([tasks.toSorted(), tabs.toSorted()])}`,
        title: names.length === 1 ? names[0]! : `Stop ${names.length} things in ${nameOf(place)}`,
        text:
          names.length === 1
            ? `In ${nameOf(place)}. What runs there ends, and the chat stays.`
            : names.map((name) => `- ${name}`).join("\n"),
        once: "always",
        bypassed: true,
        yes: ended.length > 0 ? "Stop" : "Close",
        card: {
          about: ended.length > 0 || closed.some(({ kind }) => kind === "terminal") ? "terminal" : "tabs",
          line: `In ${nameOf(place)}`,
          ends: true,
          // All of it is to be read.
          ...(names.length > 1 && { open: true as const }),
        },
      });
      // What is over by now need not be stopped.
      const now = placeOf(needs, chat);
      const open = closed.filter(({ id }) => now.tabs.some((one) => one.id === id)).map(({ id }) => id);
      if (open.length > 0) running.close(chat, open);
      const failed: string[] = [];
      for (const { id, title } of ended)
        await running.stopTask(chat, id).catch((error: Error) => failed.push(`“${title}”: ${error.message}`));
      if (failed.length > 0) throw new Error(`Not stopped: ${failed.join("; ")}. The rest is`);
      return "Stopped";
    },
  });
}

function moveTab(needs: Needs): OwnTool {
  const { running, told, own, consent, ask } = needs;
  return define({
    name: MOVE_TAB,
    title: "Move a tab",
    description:
      "Moves a terminal, a web page, a file, an App or a screen to another chat, or to and from the page Tabs. What runs " +
      "in it goes on. To use a tab of another place, move it into this chat first: the person is asked for that.",
    reads: false,
    input: z.strictObject({
      tab: z.string().describe("Its id, from list_tabs or list_running"),
      from: z.string().default(own).describe(`${CHAT}. Without it this chat`),
      to: z.string().default(own).describe(`${CHAT}. Without it this chat`),
    }),
    run: async ({ tab: id, from, to }) => {
      const place = placeOf(needs, from);
      const tab = place.tabs.find((one) => one.id === id);
      if (!tab) throw new Error(`There is no tab ${id} there`);
      const there = placeOf(needs, to);
      // The agent there gets to read it.
      if (from !== own)
        await consent.get(ask, {
          id: `move ${from} ${id} ${to}`,
          title: `Move ${told(tab).title || told(tab).kind} ${to === own ? "here" : `to ${nameOf(there)}`}`,
          text: `From ${nameOf(place)}. The agent there can then read and use it, and what runs in it goes on.`,
          once: "always",
          bypassed: true,
          yes: "Move",
          card: {
            about: tab.kind === "terminal" ? "terminal" : tab.kind === "web" ? "page" : "tabs",
            line:
              to === TABS_PAGE
                ? "It then belongs to no chat"
                : `${to === own ? "This" : "The"} agent ${to === own ? "" : "there "}can then read and use it`,
          },
        });
      await running.send(from, id, to);
      return "Moved";
    },
  });
}
