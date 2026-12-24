/** As `Input` of the DevTools protocol counts them. */
export const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 } as const;

/** On a Mac the system says what a key does in a text, and a page that nobody sees has no system to ask. */
const WORDS: Record<string, string> = {
  ...{ ArrowLeft: "moveWordLeft", ArrowRight: "moveWordRight" },
  ...{ ArrowUp: "moveToBeginningOfParagraph", ArrowDown: "moveToEndOfParagraph" },
};
const ENDS: Record<string, string> = {
  ...{ ArrowLeft: "moveToLeftEndOfLine", ArrowRight: "moveToRightEndOfLine" },
  ...{ ArrowUp: "moveToBeginningOfDocument", ArrowDown: "moveToEndOfDocument" },
};
const STEPS: Record<string, string> = {
  ...{ ArrowLeft: "moveLeft", ArrowRight: "moveRight", ArrowUp: "moveUp", ArrowDown: "moveDown" },
};

/** What the key does to a text, for those that need to be told. `there`: whether the page's computer is a Mac. */
export function editingOf(key: string, modifiers: number, there: boolean): string | undefined {
  const { Alt, Control, Meta, Shift } = MODIFIERS;
  const main = there ? Meta : Control;
  const letter = key.toLowerCase();
  if ((modifiers & ~Shift) === main) {
    if (letter === "a") return "selectAll";
    if (letter === "z") return modifiers & Shift ? "redo" : "undo";
  }
  if (!there) return undefined;
  if (key === "Backspace")
    return modifiers & Meta ? "deleteToBeginningOfLine" : modifiers & Alt ? "deleteWordBackward" : "deleteBackward";
  if (key === "Delete") return modifiers & Alt ? "deleteWordForward" : "deleteForward";
  const moves = (modifiers & Meta ? ENDS : modifiers & Alt ? WORDS : STEPS)[key];
  return moves && `${moves}${modifiers & Shift ? "AndModifySelection" : ""}`;
}
