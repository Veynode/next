import { savedAtom } from "../use-saved"

/** The person has moved the pointer with the trackpad once: until then the page says what is for what. */
export const foundAtom = savedAtom("trackpad-found", (saved) => saved === true)
