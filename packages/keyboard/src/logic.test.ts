import { describe, expect, test } from "bun:test";
import {
  cubicBezier,
  dragDismisses,
  IOS_KEYBOARD_MOTION,
  insetUnderKeyboard,
  isTap,
  keyboardOverlap,
  measureKeyboard,
  nextRest,
  panFor,
  restsAtEnd,
  revealDelta,
  takesKeyboard,
  tween,
} from "./logic";

const still = { offsetTop: 0 };

describe("measureKeyboard", () => {
  test("iOS Safari: layout keeps its height, the visual viewport shrinks", () => {
    // Measured on the iOS 27 simulator: layout 714, visual 384 once the keyboard is up.
    const frame = measureKeyboard({
      editing: true,
      pinched: false,
      layoutHeight: 714,
      restHeight: 714,
      visual: { height: 384, ...still },
    });
    expect(frame).toEqual({ height: 330, lift: 330, pan: 0 });
  });

  test("the lift does not change when the browser pans to the field", () => {
    const panned = measureKeyboard({
      editing: true,
      pinched: false,
      layoutHeight: 714,
      restHeight: 714,
      visual: { height: 384, offsetTop: 330 },
    });
    expect(panned).toEqual({ height: 330, lift: 330, pan: 330 });
  });

  test("resizes-content: the layout is already smaller, nothing to lift", () => {
    const frame = measureKeyboard({
      editing: true,
      pinched: false,
      layoutHeight: 384,
      restHeight: 714,
      visual: { height: 384, ...still },
    });
    expect(frame).toEqual({ height: 330, lift: 0, pan: 0 });
  });

  test("no keyboard when nothing is being edited", () => {
    expect(
      measureKeyboard({
        editing: false,
        pinched: false,
        layoutHeight: 714,
        restHeight: 714,
        visual: { height: 384, ...still },
      }),
    ).toBeNull();
  });

  test("a pinch zoom is not a keyboard", () => {
    expect(
      measureKeyboard({
        editing: true,
        pinched: true,
        layoutHeight: 714,
        restHeight: 714,
        visual: { height: 384, ...still },
      }),
    ).toBeNull();
  });

  test("a toolbar-sized change is not a keyboard", () => {
    expect(
      measureKeyboard({
        editing: true,
        pinched: false,
        layoutHeight: 714,
        restHeight: 714,
        visual: { height: 700, ...still },
      }),
    ).toBeNull();
    expect(
      measureKeyboard({
        editing: true,
        pinched: false,
        layoutHeight: 714,
        restHeight: 714,
        visual: { height: 692, ...still },
      }),
    ).toBeNull();
  });

  test("a layout taller than the remembered rest (toolbar folded away) counts as the rest", () => {
    const frame = measureKeyboard({
      editing: true,
      pinched: false,
      layoutHeight: 754,
      restHeight: 714,
      visual: { height: 424, ...still },
    });
    expect(frame?.height).toBe(330);
    expect(frame?.lift).toBe(330);
  });

  test("landscape", () => {
    const frame = measureKeyboard({
      editing: true,
      pinched: false,
      layoutHeight: 335,
      restHeight: 335,
      visual: { height: 153, ...still },
    });
    expect(frame).toEqual({ height: 182, lift: 182, pan: 0 });
  });
});

describe("nextRest", () => {
  const rest = { width: 402, height: 714 };
  test("follows the layout while nothing is edited", () => {
    expect(nextRest(rest, { width: 402, height: 754 }, false)).toEqual({ width: 402, height: 754 });
  });
  test("does not follow the layout down while the keyboard is up", () => {
    expect(nextRest(rest, { width: 402, height: 384 }, true)).toBe(rest);
  });
  test("grows while the keyboard is up", () => {
    expect(nextRest(rest, { width: 402, height: 754 }, true)).toEqual({ width: 402, height: 754 });
  });
  test("a new width is a new window: rotation resets the rest", () => {
    expect(nextRest(rest, { width: 874, height: 335 }, true)).toEqual({ width: 874, height: 335 });
  });
});

describe("insetUnderKeyboard", () => {
  test("the home-indicator inset goes to 0 as the keyboard arrives", () => {
    expect(insetUnderKeyboard(34, 0)).toBe(34);
    expect(insetUnderKeyboard(34, 0.5)).toBe(17);
    expect(insetUnderKeyboard(34, 1)).toBe(0);
    expect(insetUnderKeyboard(34, 3)).toBe(0);
    expect(insetUnderKeyboard(0, 0.4)).toBe(0);
  });
});

describe("revealDelta", () => {
  const area = { areaTop: 100, areaBottom: 500 };
  test("a field that already shows stays put", () => {
    expect(revealDelta({ ...area, top: 300, bottom: 340 })).toBe(0);
  });
  test("a field under the keyboard scrolls up by the least that clears the gap", () => {
    expect(revealDelta({ ...area, top: 520, bottom: 560 })).toBe(72);
    expect(revealDelta({ ...area, top: 480, bottom: 520, gap: 8 })).toBe(28);
  });
  test("a field under the top edge scrolls down", () => {
    expect(revealDelta({ ...area, top: 90, bottom: 130 })).toBe(-22);
  });
  test("a field taller than the area shows its top", () => {
    expect(revealDelta({ ...area, top: 400, bottom: 900 })).toBe(288);
  });
});

describe("motion", () => {
  test("cubic-bezier runs from 0 to 1", () => {
    for (const motion of [IOS_KEYBOARD_MOTION.rise, IOS_KEYBOARD_MOTION.fall]) {
      const f = cubicBezier(motion.curve);
      expect(f(0)).toBe(0);
      expect(f(1)).toBe(1);
      expect(f(0.5)).toBeGreaterThan(0);
      expect(f(0.5)).toBeLessThan(1);
    }
  });

  test("cubic-bezier matches the CSS ease curve", () => {
    // `ease` is cubic-bezier(0.25, 0.1, 0.25, 1); its midpoint is about 0.8024.
    expect(cubicBezier([0.25, 0.1, 0.25, 1])(0.5)).toBeCloseTo(0.8024, 3);
    expect(cubicBezier([0, 0, 1, 1])(0.3)).toBeCloseTo(0.3, 4);
  });

  test("the iOS rise is front-loaded: most of the way in the first third", () => {
    expect(cubicBezier(IOS_KEYBOARD_MOTION.rise.curve)(0.33)).toBeGreaterThan(0.8);
  });

  test("tween interpolates and finishes", () => {
    const motion = IOS_KEYBOARD_MOTION.rise;
    expect(tween(0, 300, 0, motion)).toEqual({ value: 0, done: false });
    const mid = tween(0, 300, motion.duration / 2, motion);
    expect(mid.done).toBe(false);
    expect(mid.value).toBeGreaterThan(150);
    expect(tween(0, 300, motion.duration, motion)).toEqual({ value: 300, done: true });
    expect(tween(300, 0, 1000, IOS_KEYBOARD_MOTION.fall)).toEqual({ value: 0, done: true });
  });

  test("a move that starts from the middle keeps going the right way", () => {
    const a = tween(100, 0, 100, IOS_KEYBOARD_MOTION.fall).value;
    expect(a).toBeLessThan(100);
    expect(a).toBeGreaterThan(0);
  });
});

describe("takesKeyboard", () => {
  test("text-like inputs and textareas", () => {
    expect(takesKeyboard({ tag: "INPUT", type: "text" })).toBe(true);
    expect(takesKeyboard({ tag: "input", type: "email" })).toBe(true);
    expect(takesKeyboard({ tag: "input", type: "" })).toBe(true);
    expect(takesKeyboard({ tag: "TEXTAREA" })).toBe(true);
    expect(takesKeyboard({ tag: "DIV", editable: true })).toBe(true);
  });
  test("buttons, checkboxes and files do not", () => {
    expect(takesKeyboard({ tag: "INPUT", type: "checkbox" })).toBe(false);
    expect(takesKeyboard({ tag: "INPUT", type: "button" })).toBe(false);
    expect(takesKeyboard({ tag: "INPUT", type: "file" })).toBe(false);
    expect(takesKeyboard({ tag: "BUTTON" })).toBe(false);
    expect(takesKeyboard({ tag: "DIV" })).toBe(false);
  });
  test("read-only, disabled and inputmode=none do not", () => {
    expect(takesKeyboard({ tag: "INPUT", type: "text", readOnly: true })).toBe(false);
    expect(takesKeyboard({ tag: "INPUT", type: "text", disabled: true })).toBe(false);
    expect(takesKeyboard({ tag: "INPUT", type: "text", inputMode: "none" })).toBe(false);
  });
});

describe("gestures", () => {
  test("a drag down dismisses; up, sideways and short drags do not", () => {
    expect(dragDismisses({ dx: 2, dy: 24 })).toBe(true);
    expect(dragDismisses({ dx: 0, dy: -40 })).toBe(false);
    expect(dragDismisses({ dx: 40, dy: 24 })).toBe(false);
    expect(dragDismisses({ dx: 0, dy: 6 })).toBe(false);
  });
  test("a tap stays within the slop", () => {
    expect(isTap({ dx: 3, dy: 4 })).toBe(true);
    expect(isTap({ dx: 12, dy: 0 })).toBe(false);
  });
});

describe("scrolling", () => {
  test("a list at its end is pinned; one in the middle or with nothing to scroll is not", () => {
    expect(restsAtEnd({ scrollTop: 600, clientHeight: 400, scrollHeight: 1000 })).toBe(true);
    expect(restsAtEnd({ scrollTop: 599, clientHeight: 400, scrollHeight: 1000 })).toBe(true); // within slop
    expect(restsAtEnd({ scrollTop: 300, clientHeight: 400, scrollHeight: 1000 })).toBe(false);
    expect(restsAtEnd({ scrollTop: 0, clientHeight: 400, scrollHeight: 400 })).toBe(false);
  });
});

describe("a box that ends above the keyboard", () => {
  test("gives up what the keyboard covers of it, never more than the keyboard and never less than nothing", () => {
    expect(keyboardOverlap({ bottom: 714, layoutHeight: 714, lift: 330 })).toBe(330);
    expect(keyboardOverlap({ bottom: 500, layoutHeight: 714, lift: 330 })).toBe(116);
    expect(keyboardOverlap({ bottom: 384, layoutHeight: 714, lift: 330 })).toBe(0);
    expect(keyboardOverlap({ bottom: 900, layoutHeight: 714, lift: 330 })).toBe(330);
    expect(keyboardOverlap({ bottom: 714, layoutHeight: 714, lift: 0 })).toBe(0);
  });
});

describe("panFor", () => {
  const at = { layoutHeight: 1000, lift: 400 };
  test("nothing for a field that is clear of the keyboard", () => {
    expect(panFor({ top: 500, bottom: 600, ...at })).toBe(0);
    expect(panFor({ top: 900, bottom: 950, layoutHeight: 1000, lift: 0 })).toBe(0);
  });
  test("as much as is covered and a gap, never more than the keyboard", () => {
    expect(panFor({ top: 650, bottom: 700, ...at })).toBe(108);
    expect(panFor({ top: 950, bottom: 1000, ...at })).toBe(400);
  });
  test("grows from nothing without a jump", () => {
    expect(panFor({ top: 500, bottom: 601, ...at })).toBe(2);
  });
  test("what the scroll areas around it can still do is theirs", () => {
    expect(panFor({ top: 650, bottom: 700, scrollable: 60, ...at })).toBe(48);
    expect(panFor({ top: 650, bottom: 700, scrollable: 500, ...at })).toBe(0);
  });
  test("the top of a tall field stays on the screen", () => {
    expect(panFor({ top: 40, bottom: 990, ...at })).toBe(40);
  });
});
