/** What a key press says about itself; `KeyboardEvent` has it all. */
type Press = Pick<KeyboardEvent, "key" | "shiftKey" | "isComposing" | "keyCode">

/**
 * Whether this key press sends the message. `onScreen`: the person types on a keyboard on the screen,
 * where Return is a new line and the button sends.
 */
export function enterSends(press: Press, onScreen: boolean) {
  if (press.key !== "Enter" || press.shiftKey || onScreen) return false
  // Return that takes a word from an input method (pinyin). Safari ends the composition before it
  // reports the key, so `isComposing` is already false there; 229 is what tells them apart.
  return !press.isComposing && press.keyCode !== 229
}
