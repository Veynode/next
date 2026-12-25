import type { ICONS, STICKERS } from "./drawings";

export type StickerName = keyof typeof STICKERS;
export type IconName = keyof typeof ICONS;

/** One of the app's stickers. The drawing itself is once in the document: see `Symbols`. */
export function Sticker({ name }: { name: StickerName }) {
  return (
    <svg className="st" aria-hidden="true">
      <use href={`#s-${name}`} />
    </svg>
  );
}

/** A line icon, as the system's own on the phone. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="ic"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <use href={`#i-${name}`} />
    </svg>
  );
}
