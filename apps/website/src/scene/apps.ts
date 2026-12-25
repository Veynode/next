import { $$ } from "./dom";
import { dress, lives, startFrames, turn, want } from "./frames";
import { startTheme } from "./theme";

/* The page about MCP Apps. */

function startApps() {
  const buttons = $$("[data-app]");
  for (const button of buttons)
    button.addEventListener("click", () => {
      for (const one of buttons) one.setAttribute("aria-pressed", String(one === button));
      turn(lives.apps!, `app-${button.dataset.app}`, true);
      want(lives.apps!);
    });
}

startFrames();
startTheme(dress);
startApps();
