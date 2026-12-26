import { orElse, savedAtom } from "../../shell/use-saved"

/** The person knows that Veynode has another address. */
export const movedSeen = savedAtom("moved-seen", orElse<boolean>(false))
