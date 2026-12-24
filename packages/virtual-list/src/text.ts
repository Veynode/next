import { clearCache } from "@chenglou/pretext";
import {
  measureRichInlineStats,
  type PreparedRichInline,
  prepareRichInline,
  type RichInlineItem,
} from "@chenglou/pretext/rich-inline";
import type { ReactNode } from "react";
import { fontsVersion } from "./fonts";
import { heightOf, type Sample } from "./sample";

/** The words a sample is drawn with: more than fit on a line, so that its text is as wide as it gets. */
export const WORDS = "sample ".repeat(400).trim();

/** Texts measured before the widths of their words are forgotten. They are measured again if needed. */
const TEXTS = 5000;
let texts = 0;
let known = "";

/** How a text looks, as far as it tells where its lines end. */
export interface TextStyle {
  readonly font: string;
  readonly letterSpacing: number;
}

export interface TextBlock extends TextStyle {
  readonly lineHeight: number;
  /** The room for the text. */
  readonly inside: number;
  readonly whiteSpace: "normal" | "pre-wrap";
  readonly wordBreak: "normal" | "keep-all";
  readonly tabSize: number;
}

/** A piece of a text in one style, or something else in the line that is `width` px wide. */
export type Run = RichInlineItem | { readonly width: number };

export const px = (value: string): number => parseFloat(value) || 0;

export function styleOf(css: CSSStyleDeclaration): TextStyle {
  return {
    font: `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`,
    letterSpacing: px(css.letterSpacing),
  };
}

/** What padding and borders take of a height or a width as `getComputedStyle` gives it. */
function framed(css: CSSStyleDeclaration, a: "Top" | "Left", b: "Bottom" | "Right"): number {
  if (css.boxSizing !== "border-box") return 0;
  return px(css[`padding${a}`]) + px(css[`padding${b}`]) + px(css[`border${a}Width`]) + px(css[`border${b}Width`]);
}

/** How wide what is in it can be. */
export function roomIn(el: Element): number {
  const css = getComputedStyle(el);
  return px(css.width) - framed(css, "Left", "Right");
}

export function blockOf(el: Element): TextBlock {
  const css = getComputedStyle(el);
  const lineHeight = px(css.lineHeight);
  if (lineHeight === 0) throw new Error("virtual-list: the text of a sample needs a line-height other than normal");
  return {
    ...styleOf(css),
    lineHeight,
    inside: roomIn(el),
    whiteSpace: css.whiteSpace.startsWith("pre-wrap") ? "pre-wrap" : "normal",
    wordBreak: css.wordBreak === "keep-all" ? "keep-all" : "normal",
    tabSize: px(css.tabSize),
  };
}

function prepared(runs: readonly Run[], { whiteSpace, wordBreak }: TextBlock): PreparedRichInline {
  const now = `${fontsVersion()} ${devicePixelRatio}`;
  if (now !== known || ++texts > TEXTS) {
    clearCache();
    known = now;
    texts = 0;
  }
  return prepareRichInline([...runs], { whiteSpace, wordBreak });
}

/** Browsers round widths a little differently from what is worked out here. */
const DOUBT = 0.25;

/** How many lines these runs take, one after the other; undefined if that is too close to tell. */
export function linesOf(runs: readonly Run[], block: TextBlock, width = block.inside): number | undefined {
  // Pretext knows only the browser's own tab stops, every 8 spaces.
  const { whiteSpace, tabSize } = block;
  if (whiteSpace === "pre-wrap" && tabSize !== 8 && runs.some((run) => "text" in run && run.text.includes("\t")))
    return undefined;
  const text = prepared(runs, block);
  const lines = measureRichInlineStats(text, width - DOUBT).lineCount;
  if (measureRichInlineStats(text, width + DOUBT).lineCount !== lines) return undefined;
  if (!runs.some((run) => "extraWidth" in run)) return lines;
  // Where a padded run goes on in the next line, browsers let its padding stand out at the end of this one.
  const less = runs.map((run) => ("extraWidth" in run ? { ...run, extraWidth: run.extraWidth! / 2 } : run));
  return measureRichInlineStats(prepared(less, block), width + DOUBT).lineCount === lines ? lines : undefined;
}

/** How wide the runs are when nothing wraps them. */
export const widthOf = (runs: readonly Run[], block: TextBlock): number =>
  measureRichInlineStats(prepared(runs, block), Infinity).maxLineWidth;

export interface TextReading {
  /** How high `text` is there, in place of WORDS; undefined if that is too close to tell. */
  readonly height: (text: string) => number | undefined;
  /** How high WORDS is. */
  readonly drawn: number;
}

/** Finds WORDS in what is drawn, and tells how high other texts are in its place. */
export function textIn(drawn: Element): TextReading {
  const walker = document.createTreeWalker(drawn, NodeFilter.SHOW_TEXT);
  let el: Element | null = null;
  while (!el && walker.nextNode())
    if (walker.currentNode.nodeValue?.includes(WORDS)) el = walker.currentNode.parentElement;
  if (!el) throw new Error("virtual-list: a sample of a text has to show WORDS");
  while (getComputedStyle(el).display === "inline" && el.parentElement) el = el.parentElement;
  const block = blockOf(el);
  const css = getComputedStyle(el);
  const { font, letterSpacing, lineHeight } = block;
  const height = (text: string): number | undefined => {
    const lines = linesOf([{ text, font, letterSpacing }], block);
    return lines === undefined ? undefined : lines * lineHeight;
  };
  return { height, drawn: px(css.height) - framed(css, "Top", "Bottom") };
}

/**
 * For rows that show one text. `draw` draws such a row with the text it is given.
 *
 * ```tsx
 * const bubble = textSample((text) => <Bubble>{text}</Bubble>);
 *
 * <VirtualList items={messages} samples={{ bubble }} height={(m, _, by) => by.bubble(m.text)}>
 * ```
 */
export function textSample(draw: (text: string) => ReactNode): Sample<(text: string) => number | undefined> {
  return {
    node: draw(WORDS),
    read(row) {
      const text = textIn(row);
      const around = heightOf(row) - text.drawn;
      return (words) => {
        const height = text.height(words);
        return height === undefined ? undefined : around + height;
      };
    },
  };
}
