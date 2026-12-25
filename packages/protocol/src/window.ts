/**
 * What the window of `vn desktop` gives the web app in it, as `window.veynode`. The app shows web pages in it itself, in
 * `<webview>`s; to all else in a window it is in a browser like any other. `page`: the id such a webview has.
 */
export type WindowBridge = {
  /** What is behind the window shows through it, blurred, wherever the page has no ground of its own. */
  isGlass: boolean;
  /** The glass and the pages in it are to be light or dark as the app is. */
  setTheme: (theme: "system" | "light" | "dark") => void;
  /** Where the webviews keep what they have: each has to name it. */
  partition: string;
  /**
   * Asks this of a page, in the Chrome DevTools Protocol. The first one makes its events come. The window has
   * `Veynode.mute` (`{ muted }`) and `Veynode.allow` (`WebAllow`) besides, whose answer names the device that the system
   * itself refuses (`{ refused }`). It tells with `Veynode.audible` (`{ audible }`) whether the page plays something.
   */
  send: (page: number, method: string, params: object) => Promise<object>;
  openDevTools: (page: number) => void;
  /** Hears the events of all pages, and what the person chose in the menu. Returns what ends that. */
  listen: (hear: (said: WindowSaid) => void) => () => void;
};

export type WindowSaid =
  | { page: number; method: string; params: object }
  /** `address`: they want to write one. */
  | { command: "reload" | "address" }
  /** A shortcut that works everywhere. */
  | { command: "new-chat" | "next-waiting" | "next-tab" | "previous-tab" | "shortcuts" };
