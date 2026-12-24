import { createContext, use } from "react"

/** In a dialog there is room: a command and what it printed are each by themselves, under their names. */
export const InDialogContext = createContext(false)

/**
 * For a line that only opens. In a talk the Tab key goes past those, to what can be answered; in a dialog there is
 * nothing else to go to.
 */
export const useLineTab = () => (use(InDialogContext) ? 0 : -1)
