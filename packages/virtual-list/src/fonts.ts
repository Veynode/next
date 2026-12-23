/** Counts the times text got another height at the same width: a font arrived, or the size of `rem` changed. */
let version = 0;
let listening = false;
const listeners = new Set<() => void>();

let rem = "";

export const fontsVersion = (): number => version;

/** What the heights of text depend on besides the width. */
export function textConditions(): string {
  const now = getComputedStyle(document.documentElement).fontSize;
  if (rem !== "" && rem !== now) version++;
  rem = now;
  return `${version} ${now} ${devicePixelRatio}`;
}

/** The fonts that are there, as Safari may say again and again that one begins to load that is already there. */
const there = new Set<string>();

/** Whether one is there that was not. */
function arrived(): boolean {
  const before = there.size;
  for (const { family, style, weight, stretch, unicodeRange, status } of document.fonts)
    if (status === "loaded") there.add([family, style, weight, stretch, unicodeRange].join());
  return there.size > before;
}

export function onFonts(listener: () => void): () => void {
  if (!listening && typeof document !== "undefined" && "fonts" in document) {
    listening = true;
    arrived();
    // Safari says that fonts begin to load, and not that they are there.
    let waiting = false;
    const loading = async (): Promise<void> => {
      if (waiting) return;
      waiting = true;
      await document.fonts.ready;
      waiting = false;
      if (!arrived()) return;
      version++;
      for (const each of [...listeners]) each();
    };
    document.fonts.addEventListener("loading", () => void loading());
    if (document.fonts.status === "loading") void loading();
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}
