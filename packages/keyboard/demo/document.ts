/** Demo: a page the window itself scrolls. */
import { installKeyboard, getKeyboardState } from "../src/index";
installKeyboard();
const out = document.getElementById("state") as HTMLElement;
const tick = () => {
  const s = getKeyboardState();
  out.textContent = `Keyboard: ${s.up ? "up" : "down"} · height ${s.height} · lift ${s.lift} · scrollY ${Math.round(scrollY)}`;
  requestAnimationFrame(tick);
};
tick();
const main = document.querySelector("main") as HTMLElement;
for (let i = 1; i <= 18; i++) {
  main.insertAdjacentHTML("beforeend", `<label>Field ${i}<input placeholder="Field ${i}" /></label>`);
}
main.insertAdjacentHTML(
  "beforeend",
  `<label>Notes<textarea rows="4"></textarea></label><div style="height:80px"></div>`,
);
