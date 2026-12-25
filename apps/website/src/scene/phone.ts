import { demo } from "../node/node";
import { $, $$, moves, scrollInto, small } from "./dom";
import { dress, lives, startFrames, turn } from "./frames";
import { app, install, note, openApp, safari } from "./install";
import { isSeen, redraw, startLoop, through } from "./loop";
import { clamp, ease, part } from "./maths";
import { startTheme } from "./theme";

/* The page about the app on the Home Screen, and what it takes of a computer. */

/** What Veynode takes with so many agents, in MB: measured, see sections/Light.tsx. */
function startMemory() {
  const [OWN, EACH] = [87, 72];
  const range = $<HTMLInputElement>("#agents");
  const pieces = Array.from({ length: 1 + Number(range.max) }, () => document.createElement("i"));
  $(".sum .bar").append(...pieces);
  const tell = () => {
    const n = Number(range.value);
    pieces.forEach((piece, i) => {
      piece.style.flex = `${i === 0 ? OWN : i <= n ? EACH : 0} 1 0`;
      piece.style.marginRight = i > n ? "-3px" : "";
    });
    $("#many").textContent = n === 1 ? "1 agent" : `${n} agents at once`;
    $("#total").textContent = `${OWN + EACH * n} MB`;
  };
  range.addEventListener("input", tell);
  tell();
}

/** The number turns over, and says how it was measured. */
function startFlip() {
  const [front, behind] = $$(".turns>div") as [HTMLElement, HTMLElement];
  for (const button of $$(".flip button"))
    button.addEventListener("click", () => {
      const isOver = $(".flip").classList.toggle("over");
      front.inert = isOver;
      behind.inert = !isOver;
      $("button", isOver ? behind : front).focus({ preventScroll: true });
    });
}

/**
 * The icons of the phone shake when one is held or pressed, and one that is taken away is there again when that is over.
 * `open`: what a short press on the app does.
 */
function startIcons(open: () => void) {
  const box = $("#icons");
  const icons = $$("span", box);
  for (const icon of icons)
    icon.append(Object.assign(document.createElement("em"), { className: "x", textContent: "×" }));
  const end = () => {
    box.classList.remove("edit");
    for (const icon of icons) icon.classList.remove("gone");
  };
  const puff = () => {
    const cloud = Object.assign(document.createElement("div"), { className: "puff" });
    for (let i = 0; i < 7; i++) {
      const piece = document.createElement("i");
      const angle = (i / 7) * 6.28;
      piece.style.cssText = `--x:${Math.cos(angle) * 7}cqw;--y:${Math.sin(angle) * 6 - 2}cqw`;
      cloud.append(piece);
    }
    setTimeout(() => cloud.remove(), 560);
    return cloud;
  };
  for (const icon of icons)
    icon.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!box.classList.contains("edit")) return box.classList.add("edit");
      if (!(e.target as Element).closest(".x")) return;
      icon.classList.add("gone");
      icon.append(puff());
    });
  $(".home").addEventListener("click", end);
  const app = $("#launch");
  let timer = 0;
  let wasHeld = false;
  app.addEventListener("pointerdown", () => {
    wasHeld = false;
    timer = window.setTimeout(() => {
      box.classList.add("edit");
      wasHeld = true;
    }, 500);
  });
  for (const type of ["pointerup", "pointerleave"]) app.addEventListener(type, () => clearTimeout(timer));
  app.addEventListener("click", (e) => {
    e.stopPropagation();
    if (wasHeld) return void (wasHeld = false);
    end();
    open();
  });
}

function startPhone() {
  const pwa = $("#pwa");
  const [glass, lock, knob, label] = [$(".glass", pwa), $(".lock"), $("#knob"), $(".slide b")];
  /** How far the lock is pulled by hand. */
  let slid = 0;
  let hasBegun = false;

  /** The phone is unlocked, the app installed, somebody calls, and the icon opens into the app. */
  const slideWay = () => knob.parentElement!.clientWidth - knob.offsetWidth - knob.offsetLeft * 2;
  const draw = (box: DOMRect) => {
    if (!isSeen(box)) return;
    const p = through(box);
    const slide = Math.max(ease(part(p, 0.03, 0.13)), slid);
    const gone = ease(part(p, 0.135, 0.17));
    knob.style.transform = `translate3d(${slide * slideWay()}px,0,0)`;
    label.style.opacity = String(1 - slide * 1.6);
    lock.style.transform = `translate3d(0,${-gone * 100}%,0)`;
    lock.style.visibility = gone === 1 ? "hidden" : "visible";
    glass.classList.toggle("locked", gone < 0.5);
    if (!hasBegun) {
      hasBegun = true;
      safari.snap();
    }
    const reached = [0.24, 0.31, 0.37, 0.43, 0.5].filter((at) => p >= at).length;
    install.scroll(reached, p > 0.56);
    if (p > 0.6 && !app.isOpen && demo.waits()) turn(lives.pwa!, "publish");
    app.scroll(p > 0.78);
    note.scroll(p > 0.6 && p < 0.78);
    safari.draw();
    app.draw();
  };

  // Slide to unlock: with the scroll, or by hand. At its end the page goes on to the Home Screen.
  let from: number | null = null;
  const UNLOCKED = 0.2;
  const slideBack = () => {
    if (from !== null) return;
    slid = slid < 0.01 ? 0 : slid * 0.8;
    redraw();
    if (slid > 0) requestAnimationFrame(slideBack);
  };
  knob.addEventListener("pointerdown", (e) => {
    from = e.clientX - slid * slideWay();
    knob.setPointerCapture(e.pointerId);
  });
  knob.addEventListener("pointermove", (e) => {
    if (from === null) return;
    slid = clamp((e.clientX - from) / slideWay());
    redraw();
  });
  const letGo = () => {
    if (from === null) return;
    from = null;
    if (slid <= 0.8) return slideBack();
    slid = 1;
    redraw();
    scrollInto(pwa, UNLOCKED);
    setTimeout(slideBack, 900);
  };
  knob.addEventListener("pointerup", letGo);
  knob.addEventListener("pointercancel", letGo);
  // With the keyboard.
  knob.addEventListener("click", (e) => {
    if (e.detail === 0) scrollInto(pwa, UNLOCKED);
  });

  startLoop([{ el: pwa, draw }]);
}

startFrames();
startTheme(dress);
startMemory();
startFlip();
startIcons(openApp);
if (moves) startPhone();
if (small) {
  // They are beside the phone, and on a phone there is room for them only after the scene.
  const after = Object.assign(document.createElement("div"), { className: "wrap" });
  after.append($(".facts"));
  $("#pwa").after(after);
}
