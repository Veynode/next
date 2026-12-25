import { moves, touch } from "./dom";
import { startDock } from "./dock";
import { startFinger } from "./finger";
import { startFrames } from "./frames";
import { startParts } from "./parts";
import { goToTab, startScroll } from "./scroll";

/*
 * Brings the page to life. It is loaded once, by client.ts, and takes hold of what the build has written.
 */
startFrames();
startParts(() => goToTab(0, true));
if (moves) {
  startScroll();
  startDock();
  void startFinger();
}

// A phone that is turned round, or a tablet, gets another page.
if (touch) matchMedia("(max-width:899px)").addEventListener("change", () => location.reload());

// What is moved here and the pictures push down is behind the place the address named: go there again.
const named = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
if (named) setTimeout(() => named.scrollIntoView({ behavior: "instant" }), 60);
