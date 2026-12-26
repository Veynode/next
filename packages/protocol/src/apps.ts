import type { DesktopSystem } from "./messages";
import type { McpServerConfig } from "./requests";
import type { AppCsp } from "./sandbox";

/**
 * MCP servers and their Apps (MCP Apps, spec 2026-01-26): a tool can bring a page of its own, which Veynode shows in
 * the conversation and beside it.
 */

/**
 * The Apps that come with Veynode. The person can switch each off, with the setting of its name. In a session such an App
 * has its name as its id: it is opened from the bench, not by a call of the agent's.
 */
export const OWN_APPS = ["git"] as const;
export type OwnApp = (typeof OWN_APPS)[number];

/**
 * A tool whose App the person can open by themselves, in a chat: its server says so (`_meta.ui.entrypoints`). `alone`:
 * without a chat too, in Global. Undefined: it was kept before 0.2.0-beta.6, and the server was not asked since.
 */
export type AppEntry = { tool: string; title: string; alone?: boolean };

/** A tool whose App shows files with these endings, in lower case and with their dot: its server says so. */
export type FileApp = { tool: string; title: string; extensions: string[] };
/** An App has all of a file at once. */
export const MOST_APP_FILE = 10 * 1024 * 1024;
export const opensFile = ({ extensions }: FileApp, path: string): boolean =>
  extensions.some((ending) => path.toLowerCase().endsWith(ending));

/** An MCP server the person added. Every agent on this computer gets it, through the node. */
export type McpServerInfo = {
  name: string;
  /**
   * Tells it from another one that gets its name later. Null: it is from before there were ids. Undefined: so is its
   * node, before version 92, and `server/share` cannot say there which one is meant.
   */
  id?: string | null | undefined;
  /** The program it is, or its address. Without what is secret: variables and headers stay on the node. */
  target: string;
  /** The names of its variables or headers. */
  pairs: string[];
  /** `off`: it does not run now, and starts when it is needed. `sign_in`: it wants the person to sign in. */
  status: "off" | "connecting" | "ready" | "failed" | "sign_in";
  error?: string | undefined;
  /** By the person: until they switch it on no agent gets it. */
  switchedOff?: boolean | undefined;
  /** The agents on the person's other computers may use it too: `server/share`. */
  shared?: boolean | undefined;
  /** As far as is known: it says so when it is asked for its tools. */
  entries?: AppEntry[] | undefined;
  /** The same for files. */
  opens?: FileApp[] | undefined;
  /**
   * Its service only signs people in to apps it knows. The person has to make one there, for this address, and give its
   * client ID with `server/sign_in`.
   */
  needsClient?: string | undefined;
};

/** `newest`: only of one that gets it when it starts anew. Both are undefined where that is not known. */
export type ServerVersion = { installed?: string | undefined; newest?: string | undefined };

/** Whether agents on the person's other computers can use it now. */
export const isOpenToAgents = ({ shared, switchedOff, status }: McpServerInfo): boolean =>
  shared === true && !switchedOff && status !== "sign_in";

/**
 * What tells a server from one of the same name on another computer: whatever is kept by server goes by this. `of`: that
 * computer. No server's name has a colon.
 */
export const serverKey = (name: string, of?: string): string => (of === undefined ? name : `${of}:${name}`);
/** What `serverKey` made it of. */
export function serverOfKey(key: string): { name: string; of?: string } {
  const at = key.indexOf(":");
  return at < 0 ? { name: key } : { name: key.slice(at + 1), of: key.slice(0, at) };
}

/** An MCP App that the Marketplace has. */
export type StoreApp = {
  id: string;
  /** What a computer has to run for it. Undefined: any. */
  systems?: DesktopSystem[] | undefined;
  /** Also what its server is called, once it is there. */
  name: string;
  by: string;
  /** What it is for, in a few words. */
  what: string;
  website: string;
  license?: string | undefined;
  /** What the computer has to have for it, or the person. */
  needs?: string | undefined;
  /** As a data URL. */
  icon?: string | undefined;
  /** It has one, 1014 by 660: `store/picture`. */
  hasPicture: boolean;
} & (
  | { /** The npm package, which runs on the computer. */ npm: string; args: string[]; url?: never }
  | { /** Where its service is. */ url: string; npm?: never }
);

/** What starts it, or where it is. The node lets no argument through that would have to be quoted here. */
export const configOfApp = (app: StoreApp): McpServerConfig =>
  app.npm === undefined
    ? { url: app.url, headers: {} }
    : { command: ["npx", "-y", `${app.npm}@latest`, ...app.args].join(" "), env: {} };

/** Whether a server with this `target` is that App, whoever added it and under whatever name. */
export const isServerOfApp = (app: StoreApp, target: string): boolean =>
  app.npm === undefined
    ? target.replace(/\/$/, "") === app.url.replace(/\/$/, "")
    : target.split(/\s+/).some((word) => word.replace(/(?<=.)@[^/@]*$/, "") === app.npm);

/** One call of a tool that brings an App. Its page is asked for with `app/open`. */
export type AppCall = {
  id: string;
  /** The agent's call it belongs to, or the App's own id where the agent does not say. None: the person opened it. */
  toolCallId?: string | undefined;
  /**
   * Its `serverKey`, with the id of the other computer when it is on one, here and wherever a chat keeps it. A Veynode
   * that knows nothing of these finds no such server, and does not take its own of that name.
   */
  server: string;
  tool: string;
  title: string;
  /** Names the page among those kept with the session. */
  view: string;
  input: Record<string, unknown>;
  /** The path of the file it was opened for. The App itself does not get it. */
  file?: string | undefined;
};

/** A tool's result, as MCP has it. The App reads it, Veynode does not. */
export type AppResult = Record<string, unknown>;

/** An App's page as its server gives it. */
export type AppView = {
  html: string;
  csp?: AppCsp | undefined;
  mayCopy?: boolean | undefined;
  wantsMicrophone?: boolean | undefined;
};

/** What a node hears of a server on another computer. `id`: tells it from another one that gets its name later. */
export type ServerTools = {
  id?: string | undefined;
  /** As MCP has them. */
  tools: Record<string, unknown>[];
  instructions?: string | undefined;
};

export type AppPage = {
  /** The sandbox to load into the frame. It asks for the HTML once it is there. */
  url: string;
  html: string;
  /** It may put something into the clipboard. */
  mayCopy: boolean;
  /** It asks for the microphone, which it gets only from the person. */
  wantsMicrophone: boolean;
};

/** What an App wants the agent to know with the next prompt. */
export type AppNote = {
  appId: string;
  title: string;
  /** As in `AppCall`. */
  server: string;
};
