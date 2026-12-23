import { useSyncExternalStore } from "react";
import { getKeyboardState, type KeyboardState, subscribeKeyboard } from "./index";

const DOWN: KeyboardState = { up: false, height: 0, lift: 0 };

/** Where the keyboard is now. Re-renders when it goes up or down, not on every frame of its motion. */
export function useKeyboard(): KeyboardState {
  return useSyncExternalStore(subscribeKeyboard, getKeyboardState, () => DOWN);
}
