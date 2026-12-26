import {
  configOfApp,
  isServerOfApp,
  type McpServerConfig,
  type McpServerInfo,
  type ServerVersion,
  type StoreApp,
} from "@veynode/protocol";
import { z } from "zod";

import type { Ask, Consent } from "./consent";
import { plainError, plainTarget } from "./plain-target";
import { define, type OwnTool, words } from "./tool";

export const INSTALL_APP = "install_app";
export const REMOVE_SERVER = "remove_server";

export type Market = {
  /** Those of the Marketplace that this computer can run. */
  apps(): Promise<StoreApp[]>;
  servers(): McpServerInfo[];
  version(name: string): Promise<ServerVersion>;
  /** Starts it anew, with its newest version. */
  update(name: string): Promise<unknown>;
  remove(name: string): void;
  /** As a data URL, or null. */
  logo(name: string): Promise<string | null>;
};

type Needs = {
  market: Market;
  /** Throws when a new server cannot have this name. */
  mustBeFree: (name: string) => void;
  /** Asks the person whether it is to be added. The agent goes on by itself when they have answered. */
  offer: (name: string, config: McpServerConfig, app: StoreApp) => void;
  consent: Consent;
  ask: Ask;
};

/** For the Apps of the Marketplace, and any other MCP server that is there. */
export function marketplaceTools(needs: Needs): OwnTool[] {
  return [installApp(needs), removeServer(needs)];
}

function installApp({ market, mustBeFree, offer, consent, ask }: Needs): OwnTool {
  const serverOf = (app: StoreApp) => market.servers().find(({ target }) => isServerOfApp(app, target));
  const line = (app: StoreApp) =>
    `${app.name} (${app.id})${serverOf(app) ? ", installed" : ""}: ${app.what}${app.needs ? ` Needs ${app.needs}` : ""}`;
  return define({
    name: INSTALL_APP,
    title: "Install an App",
    description:
      "Gets an App from Veynode's Marketplace, or its newer version, after the person said yes. An App is an MCP server " +
      "with pages, and all agents here get its tools. Without `app` it says which there are, and with words that are no " +
      "App's name those that have them. End your turn when it says so: you go on by yourself once the App is there.",
    reads: false,
    input: z.strictObject({ app: words(100).optional().describe("Its name or id, or words to look for") }),
    run: async ({ app: wanted }) => {
      const all = await market.apps();
      if (wanted === undefined) return all.map(line).join("\n");
      const text = wanted.toLowerCase();
      const app = all.find(({ id, name }) => id === text || name.toLowerCase() === text);
      if (!app) {
        const near = all.filter((one) => {
          const whole = `${one.id} ${one.name} ${one.by} ${one.what}`.toLowerCase();
          return text.split(/\s+/).every((word) => whole.includes(word));
        });
        return near.length > 0
          ? `Which of these:\n${near.map(line).join("\n")}`
          : `None for this computer has these words. There are: ${all.map(({ name }) => name).join(", ")}`;
      }
      const server = serverOf(app);
      if (!server) {
        mustBeFree(app.name);
        offer(app.name, configOfApp(app), app);
        return "The person is asked now. End your turn: you go on by yourself when they have answered";
      }
      const { name, switchedOff, status, target, error } = server;
      if (switchedOff) return `${name} is here, but switched off. change_settings switches it on`;
      const { installed, newest } = await market.version(name);
      if (installed !== undefined && newest !== undefined && installed !== newest) {
        await consent.get(ask, {
          id: `update ${name} ${newest}`,
          title: `Update ${name}`,
          text: `From ${installed} to ${newest}. It runs on this computer as you.`,
          once: "always",
          yes: "Update",
          card: { about: { app: name }, line: `${installed} → ${newest}` },
        });
        await market.update(name).catch((why: Error) => {
          throw new Error(plainError(why.message, target), { cause: why });
        });
        return `${name} ${newest} is here. What is new of its tools is there after this turn`;
      }
      if (status === "sign_in") return `${name} is here, and wants the person to sign in: call sign_in_server`;
      if (status === "failed") return `${name} is here, but does not work: ${plainError(error ?? "", target)}`;
      return `${name} is here already${installed ? `, ${installed}` : ""}`;
    },
  });
}

function removeServer({ market, consent, ask }: Needs): OwnTool {
  return define({
    name: REMOVE_SERVER,
    title: "Remove an MCP server",
    description:
      "Removes an App or another MCP server from Veynode on this computer, after the person said yes. Its sign-in and its " +
      "keys go with it. To have it rest only, switch it off with change_settings.",
    reads: false,
    destroys: true,
    input: z.strictObject({ name: words(100).describe("As read_settings has it") }),
    run: async ({ name }) => {
      const find = () => market.servers().find((one) => one.name === name);
      const server = find();
      if (!server) throw new Error(`There is no MCP server called ${name}. read_settings has their names`);
      const logo = (await market.logo(name).catch(() => null)) ?? undefined;
      await consent.get(ask, {
        id: `remove server ${name} ${server.id ?? server.target}`,
        title: `Remove ${name}`,
        text: `All agents on this computer lose its tools, and its sign-in and keys are forgotten: ${plainTarget(server.target)}`,
        once: "always",
        yes: "Remove",
        // Its own goes with it.
        card: { about: { app: name, logo }, line: "Its sign-in and keys go with it", ends: true },
      });
      // The person may have put another one in its place before they answered.
      const now = find();
      if (now?.id !== server.id || now?.target !== server.target)
        throw new Error(`${name} is not the same any more. Read the settings again`);
      market.remove(name);
      return "Removed";
    },
  });
}
