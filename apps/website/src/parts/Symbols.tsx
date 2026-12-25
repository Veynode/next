import { ICONS, STICKERS } from "./drawings";

const symbols = (kind: string, size: number, all: Record<string, string>) =>
  Object.entries(all)
    .map(([name, art]) => `<symbol id="${kind}-${name}" viewBox="0 0 ${size} ${size}">${art}</symbol>`)
    .join("");

/** Every drawing, once in the document. */
export const Symbols = () => (
  <svg
    width="0"
    height="0"
    style={{ position: "absolute" }}
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: symbols("s", 64, STICKERS) + symbols("i", 24, ICONS) }}
  />
);
