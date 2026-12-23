/**
 * Whether the keys may go to what came up beside a chat: not while the person writes there, went to another chat or goes
 * through the tabs with the arrow keys.
 */
export function areKeysFree(): boolean {
  const at = document.activeElement
  if (!at || at === document.body) return true
  return at.closest("[data-pane]") !== null && !at.matches('[role="tab"]:focus-visible')
}
