import { type BrowserInfo, onIos } from "@veynode/keyboard/window";

/**
 * Whether the browser itself turns a drag from the screen's edge into Back and moves the page along with
 * the finger: a browser tab on iOS does, an app on the home screen does not. With nothing to go back to
 * it leaves the drag alone. `entries` is `history.length`.
 */
export function browserSwipesBack(nav: BrowserInfo, entries: number): boolean {
  return onIos(nav) && !nav.standalone && entries > 1;
}
