import { atom } from "jotai"

/** What a page is shown as, in px of its own. `mobile`: as a phone or a tablet has it, with fingers. */
export type Size = { width: number; height: number; mobile: boolean }

export const SIZES: (Size & { id: string; name: string })[] = [
  { id: "small-phone", name: "Small phone", width: 360, height: 800, mobile: true },
  { id: "phone", name: "Phone", width: 402, height: 874, mobile: true },
  { id: "tablet", name: "Tablet", width: 834, height: 1194, mobile: true },
  { id: "laptop", name: "Laptop", width: 1280, height: 800, mobile: false },
]
export const FIT = "fit"
const LEAST = 200
const MOST = 4000

/** By tab, as long as the app is open. One that is not here is as large as there is room. */
export const sizesAtom = atom<Record<string, Size | undefined>>({})

const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]
/** How large a page without a size of its own is shown, by tab, as long as the app is open. */
export const zoomsAtom = atom<Record<string, number | undefined>>({})
export const zoomed = (zoom: number, step: -1 | 0 | 1): number =>
  step === 0 ? 1 : (ZOOMS[Math.max(0, ZOOMS.indexOf(zoom)) + step] ?? zoom)

export const within = (px: number) => Math.min(MOST, Math.max(LEAST, Math.round(px)))
/** Which of them it is, either way round. */
export const nameOfSize = (size: Size | undefined): string | undefined =>
  size
    ? SIZES.find(
        ({ width, height, mobile }) =>
          mobile === size.mobile &&
          ((width === size.width && height === size.height) || (width === size.height && height === size.width)),
      )?.id
    : FIT
