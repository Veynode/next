/** So long the person has typed nothing, and has seen what became of it. */
const CALM_MS = 1000

/** The keys that go together with others, and what an event calls them. */
const MODIFIERS: Record<string, string> = {
  ControlLeft: "Control",
  ControlRight: "Control",
  ShiftLeft: "Shift",
  ShiftRight: "Shift",
  AltLeft: "Alt",
  AltRight: "Alt",
  MetaLeft: "Meta",
  MetaRight: "Meta",
}
export const isModifier = (code: string) => code in MODIFIERS

/**
 * Who types is ahead of the picture. When its stream ends some of that is lost, and what follows must not go through as
 * if nothing was missing, such as the Enter after half of a command.
 */
export class LostKeys {
  /** When the last one was lost. */
  #at: number | undefined

  /** What was typed just now may be lost. */
  pause(): void {
    this.#at = performance.now()
  }

  /** Whether the computer is to hear of a key now. */
  hears(live: boolean): boolean {
    return live && (this.#at === undefined || performance.now() - this.#at >= CALM_MS)
  }

  /** The same, for one that is typed now. */
  counts(live: boolean): boolean {
    const isHeard = this.hears(live)
    this.#at = isHeard ? undefined : performance.now()
    return isHeard
  }
}

/** The modifiers that are down here, and whether the computer knows. It lets go of them when a stream ends. */
export class Modifiers {
  readonly #down = new Map<string, boolean>()

  /** One goes down or up. Returns whether to tell the computer: always when it is up and was told to be down. */
  change(code: string, down: boolean, isHeard: boolean): boolean {
    const isTold = isHeard || this.#down.get(code) === true
    if (down) this.#down.set(code, isTold)
    else this.#down.delete(code)
    return isTold
  }

  /** The computer has let go of all. */
  released(): void {
    for (const code of this.#down.keys()) this.#down.set(code, false)
  }

  /** Nobody tells here any more when one is let go. */
  forget(): void {
    this.#down.clear()
  }

  /** Those it is to hear of before this event. */
  missing(e: Pick<KeyboardEvent, "getModifierState">): string[] {
    const codes: string[] = []
    for (const [code, isTold] of this.#down) {
      if (isTold) continue
      // A browser may not have told that one is let go. AltGr is an Alt by its code only.
      if (e.getModifierState(MODIFIERS[code]!) || (code === "AltRight" && e.getModifierState("AltGraph"))) {
        codes.push(code)
        this.#down.set(code, true)
      } else this.#down.delete(code)
    }
    return codes
  }
}
