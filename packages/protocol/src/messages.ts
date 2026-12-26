import type { AskingDevice, MyAccount, SignedInAs } from "./account";
import type { AppPage, AppResult, AppView, McpServerInfo, ServerTools, ServerVersion, StoreApp } from "./apps";
import type { ComputerUse, ComputerUseStatus, DiskAccess, ScreenAnswer } from "./computer-use";
import type { Computer } from "./computers";
import type { Appearance, Config } from "./config";
import type { Notice, NoticesLet } from "./notices";
import type { Size } from "./pictures";
import type { ChosenIcon, Method, PromptContent } from "./requests";
import type {
  Agent,
  AgentInfo,
  AgentSignIn,
  SignInPage,
  Bench,
  ContextReport,
  GlobalTabs,
  LaterPart,
  LogPart,
  PastSession,
  QuotaLimit,
  Running,
  Session,
  SessionEvent,
  SessionState,
  StoreAgent,
} from "./session";
import type { ScheduledTask } from "./scheduled";
import type { Interrupted, Update } from "./update";
import type { WebEngines } from "./web";

/** What each request answers. */
export type Results = {
  "agent/list": AgentInfo[];
  "agent/store": StoreAgent[];
  "agent/size": number | null;
  "agent/install": Session | null;
  "agent/update": null;
  "agent/add": null;
  "agent/remove": null;
  "agent/sign_ins": AgentSignIn[];
  "agent/sign_in": Session | null;
  "agent/sign_in_code": null;
  "agent/sign_in_stop": null;
  "session/create": Session;
  /** With `earlier` the entries are not all after `after`: a page has nothing before them now. */
  "session/open": { state: SessionState } & LogPart;
  "session/earlier": LogPart;
  "session/later": LaterPart;
  "session/pick": SessionEvent[];
  "session/picture": PicturePart;
  /** `next`: there are chats that were not searched yet. */
  "session/search": { found: FoundChat[]; next?: SearchedUpTo | undefined };
  /** Oldest first. `more`: there are older ones, which are not in it. */
  "session/find": { found: FoundMessage[]; more?: true };
  "session/call": SessionEvent[];
  "session/leave": null;
  "session/pause": null;
  "session/prompt": null;
  "session/send_later": null;
  /** The prompt as it was sent, or null when the agent has it already. */
  "session/unqueue": PromptContent[] | null;
  "session/sent": PromptContent[];
  "session/edit": null;
  /** `prompt`: the one it was begun from, which is not in it. Empty for a copy of the whole chat. */
  "session/branch": { session: Session; prompt: PromptContent[] };
  "session/cancel": null;
  "session/shell": null;
  "session/prompts": string[];
  "session/retry": null;
  "session/go_on": null;
  "session/stop_task": null;
  "session/goal": null;
  "session/folders": null;
  "session/see_tasks": null;
  "session/answer": null;
  "session/disallow": null;
  "session/run": null;
  "session/secret": null;
  "session/configure": null;
  "session/agent": null;
  "session/rename": null;
  "session/suggest_title": string;
  "session/archive": null;
  "session/pin": null;
  "session/icon": null;
  /** Null when the agent does not tell more than `SessionState.usage`. */
  "session/context": ContextReport | null;
  /** Null when the agent does not tell. Empty when no limit is known, as with an API key. "asleep": it does not run. */
  "session/quota": QuotaLimit[] | "asleep" | null;
  /** `reading`: the agent has not told all of them yet. Asked again, it goes on. */
  "history/list": { sessions: PastSession[]; more: boolean; reading: boolean };
  "history/import": Session;
  "session/remove": null;
  /** The id of the tab. */
  "bench/open": string;
  "bench/close": null;
  "bench/move": null;
  "bench/reopen": string;
  /** The id of the tab there. */
  "bench/send": string;
  "terminal/create": Session;
  "terminal/open": null;
  "terminal/resize": null;
  "terminal/install": null;
  "terminal/restart": null;
  "desktop/open": DesktopShown;
  "desktop/clipboard": string;
  "desktop/windows": DesktopWindow[];
  "desktop/capture": DesktopPicture;
  "desktop/picture": DesktopPicture;
  "desktop/apps": DesktopApp[];
  /** A PNG in base64. Null: it has none, or is not there any more. */
  "desktop/app_icon": string | null;
  /** The name of the browser it is in. A page that is new there is empty, and has yet to go to its address. */
  /** `isYours`: see `yoursOf`. */
  "web/open": { engine: string; isYours: boolean };
  "web/moved": null;
  "web/icon": null;
  "web/install": null;
  "web/uninstall": null;
  "web/clear": null;
  "web/sites": { sites: string[] };
  "web/sign_out": null;
  "web/link": null;
  "window/open": null;
  "window/place": null;
  "channel/ack": null;
  "channel/close": null;
  "app/open": AppPage;
  "app/call": AppResult;
  "app/read": AppResult;
  "app/note": null;
  "config/set": null;
  "computer_use/status": ComputerUseStatus;
  "computer_use/settings": null;
  "disk/status": DiskAccess | null;
  "disk/settings": null;
  "computer_use/stop": null;
  "computer_use/run": ScreenAnswer;
  "computer_use/release": null;
  "store/apps": StoreApp[];
  "store/picture": string | null;
  "server/add": null;
  "server/edit": null;
  "server/remove": null;
  "server/switch": null;
  "server/share": null;
  /** The page to sign in on, for a browser on that computer. Null: it wants a client first (`needsClient`). */
  "server/sign_in": string | null;
  /** The id of its tab. Null: as above. */
  "server/sign_in_tab": string | null;
  "server/connect": null;
  "server/version": ServerVersion;
  "server/update": null;
  "server/logo": string | null;
  "server/stay": null;
  "server/tools": ServerTools;
  "server/view": AppView;
  "server/read": AppResult;
  "server/call": AppResult;
  "server/cancel": null;
  "server/rest": null;
  "server/let_go": null;
  "account/read": MyAccount | null;
  "account/sign_up": SignedInAs;
  "account/sign_in": SignedInAs;
  "account/verified": SignedInAs | null;
  "account/recover": SignedInAs;
  "account/start_over": SignedInAs;
  "account/forgot": null;
  "account/login_code": { code: string; until: number };
  "account/controlled_code": { code: string; until: number };
  /** `page`: the address that is scanned. `key`: how to ask for who has. `until`: when it is good no more. */
  "account/show_scan": { page: string; key: string; until: number };
  "account/scanned": AskingDevice | null;
  "account/let_in": null;
  "account/peek": { email: string; controlled?: true };
  "account/join": null;
  "account/change_password": null;
  "account/set_password": null;
  "account/recovery_code": { code: string };
  "account/remove_device": null;
  "account/remove_passkey": null;
  "account/sign_out": null;
  /** `mailed`: it goes with the link in a mail. Else it is gone. */
  "account/delete": { mailed: boolean };
  /** Null: it is still as `known` says. */
  "file/read": FileContent | null;
  "file/part": null;
  "file/write": WrittenFile;
  "file/list": FileListing | null;
  "file/find": FoundFiles;
  "file/where": string | null;
  "folder/list": Folder;
  "folder/create": Folder;
  "folder/icon": null;
  "notices/set": null;
  "notices/remove": null;
  "notices/attend": null;
  "notices/allow": { let: NoticesLet };
  "notices/show": null;
  "scheduled/set": string;
  "scheduled/remove": null;
  "scheduled/run": null;
  "scheduled/pause": null;
  "scheduled/see": null;
  "scheduled/forbid": null;
  "scheduled/result": string | null;
  "update/check": null;
  /** Those that it would break into: then it did nothing. */
  "update/now": Interrupted;
};

/** `bytes`: how many all of it has. */
export type PicturePart = { mimeType: string; bytes: number };

export type FileContent =
  /** Nothing is there, or not any more. */
  | { kind: "missing"; version: string }
  /**
   * `cut`: this is only the beginning of it. `bytes`: so many all of it has, which comes with `file/part`. Since 66.
   * `edit`: it can be changed with `file/write`. Since 101.
   */
  | { kind: "text"; version: string; text: string; cut: boolean; bytes?: number; edit?: true }
  /**
   * `data`: in base64. `of`: so large, in px, is the picture itself, where a copy would do. `edit`: as above, of an SVG
   * that was asked for as it is.
   */
  | { kind: "picture"; version: string; mimeType: string; data: string; of?: Size | undefined; edit?: true }
  /** A video or a sound, which `within` changes nothing of. What is in it comes with `file/part`. */
  | { kind: "media"; version: string; mimeType: string; bytes: number }
  /** What a page cannot show: nothing of the above, or too large. `bytes`, `mimeType`: to save it, as above. Since 66. */
  | { kind: "other"; version: string; why: "format" | "size"; bytes?: number; mimeType?: string };

/** `changed`: nothing was written, as somebody else had changed the file before. `now`: what is in it. */
export type WrittenFile = { kind: "saved"; version: string; bytes: number } | { kind: "changed"; now: FileContent };

/** A folder that was asked for and is not here cannot be opened, or is gone. */
export type FileListing = { version: string; folders: { path: string; entries: FileEntry[] }[] };

/** `ignored`: Git does not keep it. */
export type FileEntry = { name: string; folder?: true; ignored?: true };

/** Of a chat, the message that was found: the entry it begins with, when that was, and a line of it. */
export type FoundChat = { sessionId: string; seq: number; at: number; text: string };
/** The entry that a message begins with, and when that was. */
export type FoundMessage = Pick<FoundChat, "seq" | "at">;
/** The last chat that was searched, by when it was used last. */
export type SearchedUpTo = { at: number; id: string };

/** `more`: these are not all, or not every folder was looked at. */
export type FoundFiles = { paths: string[]; more: boolean };

export type Folder = {
  path: string;
  parent: string | null;
  folders: { name: string; path: string }[];
};

/** The folders that were given an icon of their own, by path. */
export type FolderIcons = Record<string, ChosenIcon>;

/** What a computer runs: for the names of its keys and what they do, and for which Apps it can have. */
export type DesktopSystem = "mac" | "linux" | "windows";
export type ScreenDisplay = { id: string; name: string };
/**
 * `displays`: those to choose from, the main one first, and none where all are shown as one. `display`: the one that is
 * shown. `windows`: `desktop/windows` and `desktop/capture` work there.
 */
export type DesktopShown = {
  windows?: boolean;
  system: DesktopSystem;
  displays?: ScreenDisplay[];
  display?: string | undefined;
};
/** A window there, for a picture of it. */
export type DesktopWindow = { id: string; app: string; title: string };
/** An app that is installed there. `runs`: it is open now. */
export type DesktopApp = { id: string; name: string; runs: boolean };
/** `data` is base64. */
export type DesktopPicture = { data: string; mimeType: string };

/** What a node sends: the answer to a request, or something that happened. */
export type NodeMessage =
  | { id: number; result: Results[Method] }
  | { id: number; error: string }
  /** The first message on every connection. */
  | {
      event: "hello";
      protocol: number;
      /** `OLDEST_PROTOCOL` of that node. */
      oldest: number;
      agents: Agent[];
      /** Those that were removed: their chats are still there. */
      removedAgents: Agent[];
      sessions: Session[];
      /** Undefined from a browser that is a device by itself: it has no tabs. */
      global?: GlobalTabs;
      /** Of the chats where something does. What is in `global` is not in it. Undefined from a node before 79, and as `global`. */
      running?: Running[];
      folderIcons: FolderIcons;
      servers: McpServerInfo[];
      config: Config;
      computerUse: ComputerUse | null;
      /** Whether it has what it takes for agents to use its apps. `config.computerUse` says whether they may. */
      hasScreen: boolean;
      /** What this computer's system calls it. The person may call it something else: `Config.name`. */
      name: string;
      /** Undefined from a node before 0.2.0-beta.22, and as `global`. */
      system?: DesktopSystem;
      /** Whether it has a desktop that `desktop/open` can show. */
      hasDesktop: boolean;
      /** Whether it can be kept from falling asleep, as `config.preventSleep` says. Undefined from one before 63. */
      canPreventSleep?: boolean;
      /** Undefined as `global`. */
      webEngines?: WebEngines;
      /** Undefined from a node before 0.2.0-beta.12, and from one in development. */
      update?: Update | undefined;
      scheduled: ScheduledTask[];
      /** The others of the person's account. Only a page on the computer itself hears of them. */
      computers: Computer[];
      /** The id that those know this one by. Undefined as `computers` is empty, and from a node before 91. */
      here?: string | undefined;
    }
  /** A session is new or its line in the list changed. */
  | { event: "session"; session: Session }
  | { event: "session_removed"; sessionId: string }
  /** Its icons, and those of `state` and `hello`, may be left out: see `told-icons.ts`. */
  | { event: "global"; bench: Bench }
  /** What runs beside a chat has changed. With nothing in it, nothing does any more. */
  | { event: "running"; running: Running }
  /** All of them, after one changed. */
  | { event: "folder_icons"; folderIcons: FolderIcons }
  /** Those that are installed, after one came or went. */
  | { event: "agents"; agents: Agent[]; removedAgents: Agent[] }
  /** The page on which the person signs in to an agent, as `agent/sign_in` asked. */
  | ({ event: "agent_sign_in"; agent: string } & SignInPage)
  | { event: "servers"; servers: McpServerInfo[] }
  | { event: "config"; config: Config }
  | { event: "update"; update: Update }
  /** All of them, after one changed or ran. */
  | { event: "scheduled"; scheduled: ScheduledTask[] }
  /** The agent of a chat that this page has open changes how the page looks, as the person asked it to. */
  | { event: "appearance"; appearance: Appearance }
  | { event: "computers"; computers: Computer[]; here?: string | undefined }
  /** An agent began to use this computer's apps, or is done with it. */
  | { event: "computer_use"; using: ComputerUse | null }
  /** The person at that computer ended what the agent of this session does there. For the computer the session is on. */
  | { event: "computer_use_stopped"; sessionId: string }
  /** A desktop's channel has ended. `taken`: another page has the control now. */
  | { event: "desktop_closed"; channel: number; taken: boolean }
  | { event: "web_engines"; webEngines: WebEngines }
  /** The page of a tab is not on this channel any more. `taken`: another page of the web app shows it now. */
  | { event: "web_closed"; channel: number; taken: boolean; why?: string | undefined }
  /** For a connection that asked for it: see `notices/set`. */
  | { event: "notice"; notice: Notice }
  /** For the sessions this connection has open. */
  | { event: "state"; sessionId: string; state: Partial<SessionState> }
  | { event: "log"; sessionId: string; entries: SessionEvent[] }
  /** Its log is gone from this entry on (`session/edit`): what a page has of it is to be read anew. */
  | { event: "log_cut"; sessionId: string; seq: number };
