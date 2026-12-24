/** Whether the Tab key was the last that the person did here. */
let isTab = false
if (typeof document !== "undefined") {
  document.addEventListener("keydown", ({ key }) => (isTab = key === "Tab"), { capture: true })
  document.addEventListener("pointerdown", () => (isTab = false), { capture: true })
}

/**
 * For a field that has just got the focus. A browser takes each one for reached by the keyboard, also one that was pressed,
 * where the cursor says enough: the ring is only for the Tab key.
 */
export function markByTab(field: HTMLElement): void {
  field.toggleAttribute("data-by-tab", isTab)
}
