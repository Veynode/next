import type { Entry } from "../match";

/** A finger that scrolls has mostly moved by then: no page is built for it. */
const PRESS_MS = 40;
/** So far a finger moves in a tap. The browser takes it for a scroll later than this. */
const SLOP = 4;
/** The click comes right after the finger is lifted. If none has come by then, the page goes again. */
const CLICK_MS = 500;

/**
 * The page behind a link that is being pressed (see `prepare` of `Link`). `StackView` builds it out of sight, in the
 * time the finger takes to lift, so that it only has to slide in on the click.
 */
export class Ahead {
  #entry: Entry | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #unlisten = (): void => {};
  readonly #listeners = new Set<() => void>();

  get = (): Entry | undefined => this.#entry;
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  press(entry: Entry, at: { readonly clientX: number; readonly clientY: number }): void {
    this.#unlisten();
    this.#showIn(PRESS_MS, entry);
    const lifted = (): void => end(CLICK_MS);
    const cancelled = (): void => end(0);
    const moved = (e: PointerEvent): void => {
      if (Math.hypot(e.clientX - at.clientX, e.clientY - at.clientY) > SLOP) cancelled();
    };
    const end = (ms: number): void => {
      this.#unlisten();
      this.#showIn(ms, undefined);
    };
    this.#unlisten = () => {
      window.removeEventListener("pointerup", lifted, true);
      window.removeEventListener("pointercancel", cancelled, true);
      window.removeEventListener("pointermove", moved, true);
    };
    window.addEventListener("pointerup", lifted, true);
    window.addEventListener("pointercancel", cancelled, true);
    window.addEventListener("pointermove", moved, true);
  }

  #showIn(ms: number, entry: Entry | undefined): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      if (this.#entry === entry) return;
      this.#entry = entry;
      for (const listener of this.#listeners) listener();
    }, ms);
  }
}
