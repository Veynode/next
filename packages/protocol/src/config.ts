import type { ChosenIcon } from "./requests";
import { AUTO_ENGINE, type WebConfig } from "./web";

/** `Default` is light or dark as the page is, the others always. Their colours are the page's to know. */
export const TERMINAL_THEMES = ["Default", "Light", "Dark"] as const;

export type TerminalConfig = {
  theme: (typeof TERMINAL_THEMES)[number];
  /** As it is called on the device that shows the terminal. */
  fontFamily: string;
  fontSize: number;
};

/** How the page itself looks, in one browser. The first is the usual one. Their colours are the page's to know. */
export const THEMES = ["system", "light", "dark"] as const;
export const ACCENTS = ["blue", "teal", "green", "yellow", "orange", "pink", "purple"] as const;
export type Appearance = {
  theme?: (typeof THEMES)[number] | undefined;
  color?: (typeof ACCENTS)[number] | undefined;
};

/**
 * While what a computer does not fall asleep by itself, each more than the one before. `waiting`: also while an agent
 * waits for the person, for a while, and before something that is due soon. `always`: as long as Veynode runs there.
 */
export const PREVENT_SLEEP = ["never", "working", "waiting", "always"] as const;
export type PreventSleep = (typeof PREVENT_SLEEP)[number];

export const SYNC_SINCE = ["week", "month", "all"] as const;
export type SyncSince = (typeof SYNC_SINCE)[number];

/** What the person set in `config.json`, in Settings or by hand. */
export type Config = {
  terminal: TerminalConfig;
  /** Whether agents may ask to use this computer's apps. */
  computerUse: boolean;
  /** Whether both Command keys, or both Ctrl keys, send the window in front to a chat, while `vn desktop` is open. */
  windowShots: boolean;
  /** The browser that is a tab beside a session. */
  web: WebConfig;
  /** Whether it changes to a new version by itself, while nobody and no agent uses it. */
  autoUpdate: boolean;
  preventSleep: PreventSleep;
  /** Whether all sessions of its agents are chats here, also those begun elsewhere. */
  syncChats: boolean;
  /** Of these only the ones used in that time. */
  syncSince: SyncSince;
  /** Whether the Git App that comes with Veynode is used here. It is called as in `OWN_APPS`. */
  git: boolean;
  /** This computer's, wherever it is shown. Without one it has the usual one of its kind. */
  icon?: ChosenIcon | undefined;
  /** What the person calls this computer, wherever it is shown. Without it, it is called as its system says. */
  name?: string | undefined;
  /** What in the file is not right, and is left out. */
  problem?: string;
};

export const defaultConfig: Config = {
  terminal: { theme: "Default", fontFamily: "JetBrains Mono", fontSize: 13 },
  computerUse: true,
  windowShots: true,
  autoUpdate: true,
  preventSleep: "waiting",
  syncChats: false,
  syncSince: "month",
  git: true,
  web: { engine: AUTO_ENGINE, closedToAgents: [] },
};
