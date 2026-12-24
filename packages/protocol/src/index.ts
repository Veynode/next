/** Raise it with every change to a message or a channel. */
export const PROTOCOL_VERSION = 53;
/** The oldest version this one still speaks with. Raise it to the one above, unless the change only added something. */
export const OLDEST_PROTOCOL = 24;
/** Whether this version and that of somebody's `hello` still speak with each other. */
export const speaksWith = ({ protocol, oldest }: { protocol: number; oldest: number }): boolean =>
  OLDEST_PROTOCOL <= protocol && oldest <= PROTOCOL_VERSION;
/**
 * What never changes, whatever is raised: `protocol`, `oldest`, `name` and `update` of `hello`, the event `update`, and
 * the requests `update/check` and `update/now` with their answers, as 0.2.0-beta.12 has them (update.test.ts). With
 * these a page can bring a computer that is too old for it to the newest version. An optional field may be added.
 */
export const NEVER_CHANGES: ReadonlySet<string> = new Set(["hello", "update", "update/check", "update/now"]);
/*
 * What a computer has since when, for the page of a newer one. At a merge that changes the version these change with it,
 * and Git shows no conflict for them.
 */
/** Since this one a chat can have the screen of its computer beside it: the tab `desktop`. */
export const DESKTOP_PROTOCOL = 25;
/** Since this one a computer gives a picture of its screen: `desktop/picture`. */
export const PICTURE_PROTOCOL = 27;
/** Since this one, `session/prompt` and `session/unqueue` can be asked again when nobody knows whether they arrived. */
export const ASKED_AGAIN_PROTOCOL = 28;
/** Since this one pages are shown in the person's own browser. One before started another one of that kind. */
export const YOURS_PROTOCOL = 35;
/** Since this one a computer says which sites may know the person: `web/sites`. */
export const SITES_PROTOCOL = 35;
/** Since this one a computer can get agents that Veynode does not know by itself: `agent/store`, `agent/add`. */
export const STORE_PROTOCOL = 41;
/** Since this one agents use the screens of other computers. */
export const OTHERS_PROTOCOL = 42;
/** Since this one a computer can say when an agent waits or is done: `notices/set`, `notices/attend`. */
export const NOTICES_PROTOCOL = 43;
/** Since this one a computer says what is left of the account of an agent: `session/quota`. */
export const QUOTA_PROTOCOL = 44;
/** Since this one an MCP server can be changed: `server/edit`. */
export const EDIT_SERVER_PROTOCOL = 45;
/** Since this one a chat can be put away: `session/archive`. */
export const ARCHIVE_PROTOCOL = 47;
/** Since this one a computer makes a folder: `folder/create`. */
export const CREATE_FOLDER_PROTOCOL = 47;
/** Since this one a chat runs what is written after a `!` (`session/shell`), and its agent is told what a name after an @ is. */
export const COMPOSER_PROTOCOL = 47;
/** Since this one a chat can have the screen of another computer beside it: the tab `screen`. */
export const SCREEN_PROTOCOL = 48;
/** Since this one a computer gets its own updates: `update/check`, `update/now`. */
export const UPDATE_PROTOCOL = 49;
/** Since this one `session/cancel` also ends what the person runs with a `!`. */
export const STOPS_SHELL_PROTOCOL = 53;
/** The code a node closes a socket with whose page did not say its key: it hears and says nothing. */
export const LOCKED = 4001;

export * from "./account";
export type * from "./acp";
export * from "./apps";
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
