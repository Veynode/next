/** What can be done with a tab: in the strip's menu, and on a phone in a dialog. */
export const CLOSE = "Close"
export const CLOSE_OTHERS = "Close others"
export const CLOSE_RIGHT = "Close tabs to the right"
export const REOPEN = "Reopen closed tab"

type Tabs = readonly { id: string }[]

export const othersOf = (tabs: Tabs, id: string) => tabs.map((tab) => tab.id).filter((one) => one !== id)
export const rightOf = (tabs: Tabs, id: string) =>
  tabs.slice(tabs.findIndex((tab) => tab.id === id) + 1).map((tab) => tab.id)
