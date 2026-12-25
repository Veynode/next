import { demo } from "../node/node";
import { $ } from "./dom";
import { isIdle, lives } from "./frames";

/** What it presses on the Linux desktop, over and over but for the first. */
const GOALS = ["dock", "1", "remind", "0", "remind"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A finger on the trackpad, until the visitor's own is there. It really moves the pointer of the desktop in the phone. */
export async function startFinger() {
  const dot = $("#away .finger");
  const hand = lives.hand!;
  for (let n = 0; ;) {
    await sleep(500);
    if (!isIdle(hand)) {
      dot.classList.remove("on");
      continue;
    }
    const w = hand.frame!.contentWindow as Window & typeof globalThis;
    const pad = w.document.querySelector("[data-slot=trackpad]");
    if (!pad) continue;
    const box = pad.getBoundingClientRect();
    const k = hand.el.clientWidth / hand.w;
    const at = { x: box.left + box.width * 0.5, y: box.top + box.height * 0.42 };
    const place = () => (dot.style.transform = `translate(${at.x * k}px,${at.y * k}px)`);
    const say = (type: "pointerdown" | "pointermove" | "pointerup") => {
      place();
      const event = { bubbles: true, cancelable: true, pointerId: 77, pointerType: "touch", isPrimary: true };
      const [button, buttons] = [type === "pointermove" ? -1 : 0, type === "pointerup" ? 0 : 1];
      pad.dispatchEvent(new w.PointerEvent(type, { ...event, clientX: at.x, clientY: at.y, button, buttons }));
    };
    const goal = demo.spot("linux", GOALS[n]!);
    dot.classList.add("on");
    for (let tries = 0; tries < 6 && isIdle(hand); tries++) {
      const pointer = demo.pointer("linux");
      if (Math.hypot(goal.x - pointer.x, goal.y - pointer.y) < 0.012) break;
      at.x = box.left + box.width * (goal.x > pointer.x ? 0.3 : 0.7);
      at.y = box.top + box.height * 0.42;
      place();
      await sleep(160);
      dot.classList.add("down");
      say("pointerdown");
      for (let i = 0; i < 150 && isIdle(hand); i++) {
        const now = demo.pointer("linux");
        const [dx, dy] = [(goal.x - now.x) * 390, (goal.y - now.y) * 244];
        const far = Math.hypot(dx, dy);
        if (far < 3) break;
        const by = Math.min(4, Math.max(0.7, far * 0.09)) / far;
        at.x += dx * by;
        at.y += dy * by;
        // At the edge of the trackpad it is lifted, and put down again.
        if (at.x < box.left + 20 || at.x > box.right - 20 || at.y < box.top + 14 || at.y > box.bottom - 66) break;
        say("pointermove");
        await sleep(16);
      }
      await sleep(120);
      say("pointerup");
      dot.classList.remove("down");
      await sleep(120);
    }
    if (isIdle(hand)) {
      await sleep(260);
      dot.classList.add("down");
      say("pointerdown");
      await sleep(70);
      say("pointerup");
      dot.classList.remove("down");
      await sleep(1300);
    }
    n = n + 1 < GOALS.length ? n + 1 : 1;
  }
}
