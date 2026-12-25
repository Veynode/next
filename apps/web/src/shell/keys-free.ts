/** Where the focus was after the last step through the tabs with a shortcut. */
let stayed: Element | null = null

/** The keys stay where they are, whatever comes up now, until the focus moves. */
export const stayThere = () => {
  stayed = document.activeElement === document.body ? null : document.activeElement
  stayed?.addEventListener("blur", () => (stayed = null), { once: true })
}

/** The person goes through the tabs, with a shortcut or the arrow keys, and wants to go on. */
export function isSteppingTabs(): boolean {
  const at = document.activeElement
  return at !== null && (at === stayed || at.matches('[role="tab"]:focus-visible'))
}

/**
 * Whether the keys may go to what came up beside a chat: not while the person writes there, went to another chat or goes
 * through the tabs.
 */
export function areKeysFree(): boolean {
  const at = document.activeElement
  if (!at || at === document.body) return true
  return at.closest("[data-pane]") !== null && !isSteppingTabs()
}
