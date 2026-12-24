/**
 * MCP servers and their Apps (MCP Apps, spec 2026-01-26): a tool can bring a page of its own, which Veynode shows in
 * the conversation and beside it.
 */

/**
 * The Apps that come with Veynode. The person can uninstall each and install it again. In a session such an App has its
 * name as its id: it is opened from the bench, not by a call of the agent's.
 */
export const OWN_APPS = ["git"] as const;
export type OwnApp = (typeof OWN_APPS)[number];
/** Whether each is installed. All of them are, from the start. */
export type OwnApps = Record<OwnApp, boolean>;

/**
 * A tool whose App the person can open by themselves, in a chat: its server says so (`_meta.ui.entrypoints`). `alone`:
 * without a chat too, in Global. A node before 30 does not say it.
 */
export type AppEntry = { tool: string; title: string; alone?: boolean };

/** An MCP server the person added. Every agent on this computer gets it, through the node. */
export type McpServerInfo = {
  name: string;
  /** The program it is, or its address. Without what is secret: variables and headers stay on the node. */
  target: string;
  /** The names of its variables or headers. A node before 45 does not say. */
  pairs?: string[] | undefined;
  /** `off`: it does not run now, and starts when it is needed. `sign_in`: it wants the person to sign in. */
  status: "off" | "connecting" | "ready" | "failed" | "sign_in";
  error?: string | undefined;
  /** By the person: until they switch it on no agent gets it. */
  switchedOff?: boolean | undefined;
  /** As far as is known: it says so when it is asked for its tools. */
  entries?: AppEntry[] | undefined;
  /**
   * Its service only signs people in to apps it knows. The person has to make one there, for this address, and give its
   * client ID with `server/sign_in`.
   */
  needsClient?: string | undefined;
};

/** An MCP App that the Marketplace has. */
export type StoreApp = {
  id: string;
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

/** One call of a tool that brings an App. Its page is asked for with `app/open`. */
export type AppCall = {
  id: string;
  /** The agent's call it belongs to, or the App's own id where the agent does not say. None: the person opened it. */
  toolCallId?: string | undefined;
  server: string;
  tool: string;
  title: string;
  /** Names the page among those kept with the session. */
  view: string;
  input: Record<string, unknown>;
};

/** A tool's result, as MCP has it. The App reads it, Veynode does not. */
export type AppResult = Record<string, unknown>;

export type AppPage = {
  /** The sandbox to load into the frame. It asks for the HTML once it is there. */
  url: string;
  html: string;
  /** It may put something into the clipboard. */
  mayCopy: boolean;
  /** It asks for the microphone, which it gets only from the person. A node before 38 does not say. */
  wantsMicrophone?: boolean;
};

/** What an App wants the agent to know with the next prompt. */
export type AppNote = { appId: string; title: string; /** A node before 20 does not say. */ server?: string };
