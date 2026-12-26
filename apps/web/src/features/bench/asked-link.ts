import { atom } from "jotai"

/** A link that is to be opened beside this session or in the person's own browser. */
export type AskedLink = {
  sessionId: string
  url: string
  /** The key of the server of the App that asks. */
  server?: string
  /** The line that was pressed. Without it an App asks, whose link has no place on this page. */
  at?: DOMRect
}
/** What the menu or the dialog of LinkMenu.tsx is about. An address does not say it: it can have a secret in it. */
export const askedLinkAtom = atom<AskedLink | undefined>(undefined)
