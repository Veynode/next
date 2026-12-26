/** Raise it with every change to a message or a channel. */
export const PROTOCOL_VERSION = 101;
/** The oldest version this one still speaks with. Raise it to the one above, unless the change only added something. */
export const OLDEST_PROTOCOL = 56;
/** Since when `bench/reopen` takes a `tabId`. One from before brings back whichever was closed last. */
export const REOPENS_BY_ID = 73;
/** Since when what the person has sent can be changed, and a new chat begun from there. */
export const EDITS_SINCE = 77;
/** Since when a prompt has its id in the log too, so a page that shows it before that knows it again. */
export const PROMPT_IDS_SINCE = 78;
/** Since when a chat can be pinned: `session/pin`. */
export const PINS_SINCE = 82;
/** Since when a chat can have more folders than one: `session/folders`. */
export const FOLDERS_SINCE = 83;
/** Since when a page that nobody sees can do without what is said: `session/pause`. */
export const PAUSES_SINCE = 85;
/** Since when the apps of a computer can be named: `desktop/apps`. */
export const APPS_SINCE = 86;
/** Since when a Mac says whether its agents and terminals get at every file: `disk/status`. */
export const DISK_SINCE = 88;
/** From here on what an agent asks the person to do by hand can be refused, and not only skipped. */
export const REFUSALS_SINCE = 90;
/**
 * Since when an App beside a chat can be of a server on another computer. Both have to be this new: one from before does
 * not know `of` in a request, and would take its own server of that name. Since then a node also knows what is meant
 * by the name of an app or a server "on" another computer.
 */
export const SERVERS_ELSEWHERE_SINCE = 91;
/** Since when every agent says how one signs in to it, and none needs a terminal for that which can do without. */
export const SIGN_IN_WAYS_SINCE = 95;
/** The answer about a sign-in to an agent that is not going on, and of whose end nothing is known. */
export const NO_SIGN_IN = "This sign-in is over. Begin it again";
/** Since when a computer says which version of an App it has, and gets a newer one: `server/version`, `server/update`. */
export const APP_VERSIONS_SINCE = 94;
/** Whether this version and that of somebody's `hello` still speak with each other. */
export const speaksWith = ({ protocol, oldest }: { protocol: number; oldest: number }): boolean =>
  OLDEST_PROTOCOL <= protocol && oldest <= PROTOCOL_VERSION;
/** Since then a node finds what was said in its chats: `session/search`. */
export const SEARCHES_CHATS = 71;
/** Since then it finds all the messages of one chat that have the words: `session/find`. */
export const FINDS_IN_CHAT = 84;
/** Since then a page that is watched from elsewhere takes files and gives them: `Veynode.file` and `Veynode.download`. */
export const PAGE_FILES = 74;
/** Since then `computer_use` keeps to `closedToAgents` too, where a browser shows its address. */
export const GUARDS_BROWSERS = 81;
/** Since then a node has a sign-in to an MCP server go on in a tab of its own: `server/sign_in_tab`. */
export const SIGNS_IN_TABS = 81;
/**
 * What never changes, whatever is raised: `protocol`, `oldest`, `name` and `update` of `hello`, the event `update`, and
 * the requests `update/check` and `update/now` with their answers, as 0.2.0-beta.12 has them (update.test.ts). With
 * these a page can bring a computer that is too old for it to the newest version. An optional field may be added.
 */
export const NEVER_CHANGES: ReadonlySet<string> = new Set(["hello", "update", "update/check", "update/now"]);
/** The code a node closes a socket with whose page did not say its key: it hears and says nothing. */
export const LOCKED = 4001;
/** Before that key, as the protocols of a page's socket: see `RELAY_PROTOCOL`. */
export const LINK_PROTOCOL = "veynode-link";

export * from "./account";
export * from "./computer-look";
export type * from "./acp";
export * from "./apps";
export * from "./ask-card";
export * from "./channels";
export * from "./computer-use";
export * from "./computers";
export * from "./config";
export * from "./gateway";
export * from "./left-out";
export * from "./letters";
export * from "./links";
export * from "./media";
export * from "./mentioned";
export * from "./mentions";
export * from "./messages";
export * from "./notices";
export * from "./paths";
export * from "./pictures";
export * from "./relay";
export * from "./requests";
export * from "./scheduled";
export { NO_ZOOM } from "./no-zoom";
export {
  type AppCsp,
  sandboxDocument,
  sandboxResponse,
  sandboxUrl,
  SHARED_SANDBOX,
  sharedSandboxResponse,
} from "./sandbox";
export * from "./session";
export * from "./told-icons";
export * from "./selection";
export * from "./update";
export * from "./web";
export * from "./window";
