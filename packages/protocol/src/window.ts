import type { DesktopPicture } from "./messages";
import type { Notice } from "./notices";

/**
 * What the window of `vn desktop` gives the web app in it, as `window.veynode`. The app shows web pages in it itself, in
 * `<webview>`s; to all else in a window it is in a browser like any other. `page`: the id such a webview has.
 */
export type WindowBridge = {
  /** What is behind the window shows through it, blurred, wherever the page has no ground of its own. */
  isGlass: boolean;
  /** Pressed on both sides of the keyboard it sends the window of any app to a chat. Undefined: no key does here. */
  shotKeys: "⌘" | "Ctrl" | undefined;
  /** The glass and the pages in it are to be light or dark as the app is. */
  setTheme: (theme: "system" | "light" | "dark") => void;
  /** Where the webviews keep what they have: each has to name it. */
  partition: string;
  /**
   * Asks this of a page, in the Chrome DevTools Protocol. The first one makes its events come. The window has
   * `Veynode.mute` (`{ muted }`) and `Veynode.allow` (`WebAllow`) besides, whose answer names the device that the system
   * itself refuses (`{ refused }`), and `Veynode.inUse` (`{ ms }`), which says whether an agent has done something in the
   * page in that time, or whether something else goes on in it that the app does not see (`{ is }`). It tells with `Veynode.audible` (`{ audible }`) whether the page plays something.
   */
  send: (page: number, method: string, params: object) => Promise<object>;
  openDevTools: (page: number) => void;
  /** Hears the events of all pages, and what the person chose in the menu. Returns what ends that. */
  listen: (hear: (said: WindowSaid) => void) => () => void;
  /** Hears which notification was pressed, also the one that has opened this window. Returns what ends that. */
  onNoticePressed: (open: (notice: Notice) => void) => () => void;
  /**
   * Where in the page the picture of a `shot` belongs: it flies there. Done when it is there, or if nothing
   * flies. Undefined: it has no place, and fades.
   */
  land: (shot: string, to: ScreenBox | undefined) => Promise<void>;
};

/** A place on the screen, or in the page of the window. */
export type ScreenBox = { x: number; y: number; width: number; height: number };

/** Both Command or Ctrl keys were pressed over the window of an app: its picture, or why there is none. */
export type WindowShot = { shot: string; app: string } & (
  | { picture: DesktopPicture; problem?: undefined }
  | { picture?: undefined; problem: string }
);

export type WindowSaid =
  | { page: number; method: string; params: object }
  /** `address`: they want to write one. */
  | { command: "reload" | "address" }
  /** A picture is being taken of the window there. It flashes: the page has nothing to do yet. */
  | { command: "shot-begins"; shot: string; at: ScreenBox }
  | ({ command: "shot" } & WindowShot)
  /** What is written in that window, which takes longer. Undefined: it could not be read. */
  | { command: "shot-text"; shot: string; text: string | undefined }
  /** A shortcut that works everywhere. */
  | { command: "new-chat" | "next-waiting" | "next-tab" | "previous-tab" | "shortcuts" };
