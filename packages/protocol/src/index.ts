/** Raise it with every change to a message or a channel. */
export const PROTOCOL_VERSION = 54;
/** The oldest version this one still speaks with. Raise it to the one above, unless the change only added something. */
export const OLDEST_PROTOCOL = 24;
/** Since this one, `session/prompt` and `session/unqueue` can be asked again when nobody knows whether they arrived. */
export const ASKED_AGAIN_PROTOCOL = 28;
/** Since this one a computer can get agents that Veynode does not know by itself: `agent/store`, `agent/add`. */
export const STORE_PROTOCOL = 41;
/** Since this one a computer can say when an agent waits or is done: `notices/set`, `notices/attend`. */
export const NOTICES_PROTOCOL = 43;
/** Since this one a computer says what is left of the account of an agent: `session/quota`. */
export const QUOTA_PROTOCOL = 44;
/** Since this one an MCP server can be changed: `server/edit`. */
export const EDIT_SERVER_PROTOCOL = 45;
/** Since this one a chat can have the screen of another computer beside it: the tab `screen`. */
export const SCREEN_PROTOCOL = 48;
/** Since this one a computer gets its own updates: `update/check`, `update/now`. */
export const UPDATE_PROTOCOL = 49;
/** Since this one an agent can be asked for a chat's title: `session/suggest_title`. */
export const SUGGEST_TITLE_PROTOCOL = 53;
/** Since this one a computer reads which Apps the Marketplace has: `store/apps`. */
export const STORE_APPS_PROTOCOL = 54;
/** The code a node closes a socket with whose page did not say its key: it hears and says nothing. */
export const LOCKED = 4001;

export * from "./account";
export type * from "./acp";
export * from "./apps";
export * from "./channels";
export * from "./computer-use";
export * from "./computers";
export * from "./config";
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
export { type AppCsp, sandboxDocument, sandboxResponse, sandboxUrl, sharedSandboxResponse } from "./sandbox";
export * from "./session";
export * from "./selection";
export * from "./update";
export * from "./web";
export * from "./window";
