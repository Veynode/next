import { orElse, savedAtom } from "../../shell/use-saved"

/** The person has their phone here, or has put the offer away. */
export const phoneOffered = savedAtom("phone-offered", orElse<boolean>(false))
