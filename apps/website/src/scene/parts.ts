import { demo } from "../node/node";
import { startCopying } from "./copy";
import { $, $$, moves, small } from "./dom";
import { clearField, dress, lives, turn, want } from "./frames";
import { startTheme } from "./theme";

/** The chat that uses another computer. */
function startAcross() {
  for (const button of $$("[data-across]"))
    button.addEventListener("click", () => {
      want(lives.across!);
      clearField(lives.across!);
      demo.askAcross(button.dataset.across!);
    });
}

/** Without movement a press does what the scroll does otherwise. */
function startStill() {
  const steps = $$(".steps li");
  steps.forEach((step, n) =>
    $("button", step).addEventListener("click", () => {
      steps.forEach((one, i) => one.classList.toggle("on", i === n));
      turn(lives.hand!, HAND[n]!);
    }),
  );
}
/** What the phone in the hand shows, step by step. */
export const HAND = ["desk", "web", "ios", "grid"];

/** The page itself, with the scroll or without. `ask`: brings the tab of the web page, where a change is seen. */
export function startParts(ask: () => void) {
  startTheme(dress);
  startCopying();
  startAcross();
  if (!moves) startStill();
  for (const button of $$("[data-ask]"))
    button.addEventListener("click", () => {
      ask();
      want(small ? lives["bench-phone"]! : lives.bench!);
      demo.ask(button.dataset.ask!);
    });
  if (small) $(".try span").textContent = "The app itself. Tap it, or ask for a change:";
}
