import { orElse, savedAtom } from "./use-saved"

/** On a wide screen. */
export const sidebarOpenAtom = savedAtom("sidebar-open", orElse<boolean>(true))
