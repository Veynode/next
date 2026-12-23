import type { ReactNode } from "react";
import { heightOf, type Sample } from "./sample";
import { blockOf, linesOf, px, type Run, type TextBlock, widthOf, WORDS } from "./text";

/** What the heights need of a Markdown tree. Those of remark (mdast) are such. */
export interface MarkdownNode {
  readonly type: string;
  readonly value?: string | undefined;
  readonly children?: readonly MarkdownNode[] | undefined;
  readonly depth?: number | undefined;
  readonly ordered?: boolean | null | undefined;
  readonly spread?: boolean | null | undefined;
  readonly checked?: boolean | null | undefined;
}

const INLINE = "sample **sample** *sample* ~~sample~~ `sample` [sample](https://example.com/)";
const CODE = "```ts\nsample\nsample\n```";
const LISTS = "- sample\n- sample\n- sample\n\n1. sample\n2. sample\n3. sample";

/** One of each block, also inside a list and a quote. What is not in here is drawn to know its height. */
const SAMPLE = [
  WORDS,
  INLINE,
  `# ${INLINE}`,
  ...[2, 3, 4, 5, 6].map((depth) => `${"#".repeat(depth)} sample`),
  "- sample\n- sample\n- sample",
  "1. sample\n2. sample\n3. sample",
  "* [ ] sample\n* sample",
  ["+ sample", "sample", LISTS, "> sample", CODE].join("\n\n").replace(/\n(?=.)/g, "\n  "),
  [WORDS, LISTS, CODE].join("\n\n").replace(/^/gm, "> "),
  CODE,
  "---",
  "| sample | sample |\n| --- | --- |\n| s | s |\n| s | s |\n| s | s |",
].join("\n\n");

/** A block's margins: between others, and as the first and the last one. */
interface Edges {
  readonly top: number;
  readonly bottom: number;
  readonly first: number;
  readonly last: number;
}

/** What is around the blocks inside another one. */
interface Frame {
  readonly before: number;
  readonly after: number;
  /** How much less wide they are. */
  readonly inset: number;
}

type Face = Readonly<Record<"style" | "weight" | "size" | "family" | "spacing", string>>;

interface Reading {
  readonly edges: Edges;
  readonly text?: TextBlock;
  readonly frame?: Frame;
  /** The blocks inside. */
  readonly inside?: Blocks;
  readonly item?: Reading;
  readonly code?: {
    height: number;
    lines: number;
    line: number;
    most: number;
    bar: number;
    room: number;
    font: TextBlock;
  };
  readonly table?: Table;
  readonly height?: number;
}

type Blocks = Map<string, Reading>;

interface Table {
  readonly around: number;
  readonly head: number;
  /** Borders between rows are shared: the last row has its own. */
  readonly row: number;
  readonly last: number;
  readonly room: number;
  readonly th: TextBlock;
  readonly td: TextBlock;
  /** The padding of the cells in a column: of a head cell, of the others, and of the last column's. */
  readonly pads: readonly { readonly th: number; readonly td: number }[];
}

interface Inline {
  readonly set: Partial<Face>;
  readonly extra: number;
}

/** A tree with something in it that only drawing tells the height of. */
const UNKNOWN = Symbol("unknown");
const unknown = (): never => {
  throw UNKNOWN;
};

const kindOf = (node: MarkdownNode): string =>
  node.type === "heading" ? `heading${node.depth}` : node.type === "list" ? (node.ordered ? "ol" : "ul") : node.type;
const isBlock = (node: MarkdownNode): boolean => node.type !== "definition";
const isLoose = (list: MarkdownNode): boolean => !!list.spread || !!list.children?.some((item) => item.spread);

/**
 * For rows of Markdown: paragraphs, headings, lists, quotes, code, rules, and tables whose cells do not
 * wrap. For anything else the height is `undefined`, and the list draws the row to know.
 *
 * `draw` draws a row with the Markdown it is given, `parse` gives the same tree that is drawn there. All
 * sizes are read from the drawn sample. Inline code may be padded and in another font if its CSS says
 * `line-height: 1` and `box-decoration-break: clone`: lines then stay as high as the others.
 */
export function markdownSample(options: {
  readonly draw: (markdown: string) => ReactNode;
  readonly parse: (markdown: string) => readonly MarkdownNode[];
}): Sample<(markdown: string) => number | undefined> {
  const { draw, parse } = options;
  return {
    node: draw(SAMPLE),
    read(row) {
      const tree = parse(SAMPLE).filter(isBlock);
      const text = [...row.querySelectorAll("p")].find((p) => p.textContent === WORDS);
      const body = text?.parentElement;
      if (!body || body.children.length !== tree.length)
        throw new Error("virtual-list: `parse` and what `draw` draws are not the same blocks");
      const [first, last] = [body.firstElementChild!, body.lastElementChild!];
      const drawn = last.getBoundingClientRect().bottom - first.getBoundingClientRect().top;
      const height = heightOf(row);
      const width = px(getComputedStyle(body).width);
      const inline = readInline(tree, body);
      const alone = putAlone(elementsOf(tree, body));
      // `inside`: with the margins of what is in it, for a block whose content is always the same.
      const edgesOf: EdgesOf = (el, inside = true) => {
        const only = alone.get(el)!.firstElementChild;
        return {
          top: margin(el, "Top", inside),
          bottom: margin(el, "Bottom", inside),
          first: margin(only, "Top", inside),
          last: margin(only, "Bottom", inside),
        };
      };
      const blocks = readBlocks(tree, body, edgesOf);
      const around = height - drawn - edgesOf(first).first - edgesOf(last).last;
      for (const parent of alone.values()) parent.remove();
      // What is returned keeps all of this scope, with every element of the sample in it.
      alone.clear();
      return (markdown) => {
        try {
          const all = stack(parse(markdown).filter(isBlock), blocks, width, inline);
          return around + all.top + all.height + all.bottom;
        } catch (error) {
          if (error === UNKNOWN) return undefined;
          throw error;
        }
      };
    },
  };
}

// Reading the sample

const outerHeight = (el: Element): number => {
  const css = getComputedStyle(el);
  const inner = px(css.height);
  if (css.boxSizing === "border-box") return inner;
  return inner + px(css.paddingTop) + px(css.paddingBottom) + px(css.borderTopWidth) + px(css.borderBottomWidth);
};

/** Its margin, and that of what it begins (ends) with, where they are one. */
function margin(el: Element | null, side: "Top" | "Bottom", inside = true): number {
  if (!el) return 0;
  const css = getComputedStyle(el);
  if (css.display.startsWith("inline")) return 0;
  const own = px(css[`margin${side}`]);
  const through =
    inside &&
    css.display === "block" &&
    css.overflow === "visible" &&
    !px(css[`padding${side}`]) &&
    !px(css[`border${side}Width`]);
  return through ? Math.max(own, margin(side === "Top" ? el.firstElementChild : el.lastElementChild, side)) : own;
}

/**
 * Puts each block of the sample by itself next to where it is: margins may differ for the first and the
 * last one. All at once, so that the browser lays them out once.
 */
function putAlone(els: readonly Element[]): Map<Element, Element> {
  const alone = new Map(
    els.map((el) => {
      const parent = el.parentElement!.cloneNode(false) as Element;
      parent.append(el.cloneNode(true));
      return [el, parent];
    }),
  );
  for (const [el, parent] of alone) el.parentElement!.parentElement!.append(parent);
  return alone;
}

/** The elements of these blocks, of the blocks in them, and of one item of each list. */
function elementsOf(nodes: readonly MarkdownNode[], parent: Element): Element[] {
  return nodes.flatMap((node, i) => {
    const el = parent.children[i];
    const children = node.children ?? [];
    if (!el) return [];
    if (node.type === "blockquote") return [el, ...elementsOf(children, el)];
    if (node.type !== "list") return [el];
    const items = isLoose(node) ? children.flatMap((li, at) => elementsOf(li.children ?? [], el.children[at]!)) : [];
    return [el, el.children[1] ?? el.children[0]!, ...items];
  });
}

function frameOf(el: Element): Frame {
  const css = getComputedStyle(el);
  return {
    before: px(css.paddingTop) + px(css.borderTopWidth),
    after: px(css.paddingBottom) + px(css.borderBottomWidth),
    inset: px(css.paddingLeft) + px(css.paddingRight) + px(css.borderLeftWidth) + px(css.borderRightWidth),
  };
}

type EdgesOf = (el: Element, inside?: boolean) => Edges;

function readBlocks(
  nodes: readonly MarkdownNode[],
  parent: Element,
  edgesOf: EdgesOf,
  blocks: Blocks = new Map(),
): Blocks {
  nodes.forEach((node, i) => {
    const el = parent.children[i];
    if (!el) return;
    const kind = kindOf(node);
    // A paragraph comes first in the sample and then again, since the margins of the first may be its own.
    const before = i === 1 ? undefined : blocks.get(kind);
    const holds = kind === "ul" || kind === "ol" || kind === "blockquote";
    const edges = before?.edges ?? edgesOf(el, !holds);
    const children = node.children ?? [];
    if (kind === "ul" || kind === "ol") {
      const frame = frameOf(el);
      const inside = blocks.get("li")?.inside ?? new Map<string, Reading>();
      blocks.set("li", { edges, inside });
      // A list in a list has items like it.
      inside.set("li", { edges, inside });
      const loose = isLoose(node);
      const one = el.children[1] ?? el.children[0]!;
      children.forEach((item, at) => {
        const li = el.children[at]!;
        if (loose) readBlocks(item.children ?? [], li, edgesOf, inside);
        else inside.set("text", { edges: { top: 0, bottom: 0, first: 0, last: 0 }, text: blockOf(li) });
        const box = li.querySelector("input");
        if (box && typeof item.checked === "boolean") inside.set("box", { edges, height: roomOf(box) });
      });
      const item = before?.item ?? { edges: edgesOf(one, false), frame: frameOf(one) };
      blocks.set(kind, before ?? { edges, frame, item });
    } else if (kind === "blockquote") {
      blocks.set(kind, before ?? { edges, frame: frameOf(el), inside: readBlocks(children, el, edgesOf) });
    } else if (before) return;
    else if (kind === "code") blocks.set(kind, { edges, code: readCode(node, el) });
    else if (kind === "table") blocks.set(kind, { edges, table: readTable(el) });
    else if (kind === "thematicBreak") blocks.set(kind, { edges, height: outerHeight(el) });
    // A paragraph that flows on in the line of the one before is not one we know.
    else if (getComputedStyle(el).display === "block") blocks.set(kind, { edges, text: blockOf(el) });
  });
  return blocks;
}

const roomOf = (el: HTMLElement): number => {
  const css = getComputedStyle(el);
  return el.offsetWidth + px(css.marginLeft) + px(css.marginRight);
};

function readCode(node: MarkdownNode, el: Element): NonNullable<Reading["code"]> {
  const pre = el.querySelector("pre") ?? el;
  let area: Element = pre;
  while (area !== el && getComputedStyle(area).maxHeight === "none") area = area.parentElement!;
  const most = parseFloat(getComputedStyle(area).maxHeight);
  const height = outerHeight(el);
  // How much room a scroll bar takes, where it takes any.
  const scrolls = pre.closest<HTMLElement>("*")!;
  let wide: HTMLElement = scrolls;
  while (wide !== el && !/auto|scroll/.test(getComputedStyle(wide).overflowX)) wide = wide.parentElement!;
  const was = wide.style.overflowX;
  wide.style.overflowX = "scroll";
  const bar = outerHeight(el) - height;
  wide.style.overflowX = was;
  const font = blockOf(pre);
  if (font.whiteSpace !== "normal" || !getComputedStyle(pre).whiteSpace.startsWith("pre"))
    throw new Error("virtual-list: code in a sample must not wrap");
  return {
    height,
    lines: node.value!.split("\n").length,
    line: font.lineHeight,
    most: Number.isNaN(most) ? Infinity : height + most - outerHeight(area),
    bar,
    room: font.inside,
    font: { ...font, whiteSpace: "pre-wrap" },
  };
}

function readTable(el: Element): Table {
  const table = el.querySelector("table") ?? (el as HTMLTableElement);
  const [head, first, , last] = [...table.querySelectorAll("tr")].map((tr) => ({
    height: heightOf(tr),
    cells: [...tr.children],
  }));
  const pads = [0, 1].map((column) => ({
    th: frameOf(head!.cells[column]!).inset,
    td: frameOf(first!.cells[column]!).inset,
  }));
  return {
    around: outerHeight(el) - head!.height - 2 * first!.height - last!.height,
    head: head!.height,
    row: first!.height,
    last: last!.height,
    room: px(getComputedStyle(table).width),
    th: blockOf(head!.cells[0]!),
    td: blockOf(first!.cells[0]!),
    pads,
  };
}

const faceOf = (el: Element): Face => {
  const css = getComputedStyle(el);
  return {
    style: css.fontStyle,
    weight: css.fontWeight,
    size: css.fontSize,
    family: css.fontFamily,
    spacing: css.letterSpacing,
  };
};

/** What each inline style sets, and what it leaves as it is around it: read in a paragraph and in a heading. */
function readInline(tree: readonly MarkdownNode[], body: Element): Map<string, Inline> {
  const [text, title] = [body.children[1]!, body.children[2]!];
  const [inText, inTitle] = [faceOf(text), faceOf(title)];
  const styles = new Map<string, Inline>();
  tree[1]!
    .children!.filter((node) => node.type !== "text")
    .forEach((node, i) => {
      const [a, b] = [faceOf(text.children[i]!), faceOf(title.children[i]!)];
      const set = Object.fromEntries(
        (Object.keys(a) as (keyof Face)[])
          .filter((key) => a[key] !== inText[key] || b[key] !== inTitle[key])
          .map((key) => [key, a[key]]),
      );
      styles.set(node.type, { set, extra: frameOf(text.children[i]!).inset });
    });
  return styles;
}

// Heights

interface Box {
  readonly top: number;
  readonly height: number;
  readonly bottom: number;
}

function stack(
  nodes: readonly MarkdownNode[],
  blocks: Blocks,
  width: number,
  inline: Map<string, Inline>,
  prefix?: Run,
): Box {
  let [top, height, bottom] = [0, 0, 0];
  nodes.forEach((node, i) => {
    const reading = blocks.get(kindOf(node)) ?? unknown();
    const box = boxOf(node, reading, blocks, width, inline, i === 0 ? prefix : undefined);
    const above = i === 0 ? reading.edges.first : reading.edges.top;
    const below = i === nodes.length - 1 ? reading.edges.last : reading.edges.bottom;
    if (i === 0) top = Math.max(above, box.top);
    else height += Math.max(bottom, above, box.top);
    height += box.height;
    bottom = Math.max(below, box.bottom);
  });
  return { top, height, bottom };
}

/** A block without its own margins. What is left of the margins inside it is in `top` and `bottom`. */
function boxOf(
  node: MarkdownNode,
  reading: Reading,
  blocks: Blocks,
  width: number,
  inline: Map<string, Inline>,
  prefix?: Run,
): Box {
  const flat = (height: number): Box => ({ top: 0, height, bottom: 0 });
  if (reading.text) return flat(textHeight(node.children ?? [], reading.text, width, inline, prefix));
  if (reading.item) {
    const { item, frame } = reading;
    const inside = width - frame!.inset - item.frame!.inset;
    const loose = isLoose(node);
    const inner = blocks.get("li")!.inside!;
    let [top, height, bottom] = [0, 0, 0];
    node.children!.forEach((li, i, all) => {
      const content = (li.children ?? [])
        .filter(isBlock)
        .map((child) => (!loose && child.type === "paragraph" ? { ...child, type: "text" } : child));
      const box = typeof li.checked === "boolean" ? { width: (inner.get("box") ?? unknown()).height! } : undefined;
      if (content.length === 0 || (box && !/^(text|paragraph)$/.test(content[0]!.type))) unknown();
      const one = framed(stack(content, inner, inside, inline, box), item.frame!);
      const above = Math.max(i === 0 ? item.edges.first : item.edges.top, one.top);
      if (i === 0) top = above;
      else height += Math.max(bottom, above);
      height += one.height;
      bottom = Math.max(i === all.length - 1 ? item.edges.last : item.edges.bottom, one.bottom);
    });
    return framed({ top, height, bottom }, frame!);
  }
  if (reading.inside)
    return framed(
      stack((node.children ?? []).filter(isBlock), reading.inside, width - reading.frame!.inset, inline),
      reading.frame!,
    );
  if (reading.code) {
    const { height, lines, line, most, bar, font } = reading.code;
    const value = node.value ?? "";
    const long = bar > 0 && widthOf([{ text: value.replace(/\t/g, "    "), ...font }], font) > font.inside;
    return flat(Math.min(most, height + (value.split("\n").length - lines) * line + (long ? bar : 0)));
  }
  if (reading.table) return flat(tableHeight(node, reading.table, inline));
  return flat(reading.height ?? unknown());
}

/** Margins leave a block that has no padding or border on that side. */
const framed = ({ top, height, bottom }: Box, { before, after }: Frame): Box => ({
  top: before ? 0 : top,
  height: height + (before && before + top) + (after && after + bottom),
  bottom: after ? 0 : bottom,
});

function tableHeight(node: MarkdownNode, table: Table, inline: Map<string, Inline>): number {
  const [head, ...rows] = node.children!.map((row) => row.children ?? []);
  if (!head || rows.length === 0) return unknown();
  let wide = 0;
  head.forEach((_, column) => {
    const pad = table.pads[column === head.length - 1 ? 1 : 0]!;
    const widths = [head, ...rows].map((row, i) => {
      const [first, ...more] = runsOf(row[column]?.children ?? [], i === 0 ? table.th : table.td, inline);
      if (more.length > 0) unknown();
      return widthOf(first!, table.td) + (i === 0 ? pad.th : pad.td);
    });
    wide += Math.max(...widths);
  });
  // Columns share the room in the browser's own way as soon as a cell wraps, and a row without words is lower.
  const empty = [head, ...rows].some((row) => row.every((cell) => !cell.children?.length));
  if (wide > table.room - 1 || empty) unknown();
  return table.around + table.head + (rows.length - 1) * table.row + table.last;
}

function textHeight(
  nodes: readonly MarkdownNode[],
  block: TextBlock,
  width: number,
  inline: Map<string, Inline>,
  prefix?: Run,
): number {
  const parts = runsOf(nodes, block, inline);
  if (prefix) parts[0] = [prefix, { text: " ", ...block }, ...parts[0]!];
  // A line break at the very end makes no line.
  if (parts.length > 1 && parts.at(-1)!.length === 0) parts.pop();
  const lines = parts.reduce(
    (sum, runs) => sum + (runs.length === 0 ? 1 : (linesOf(runs, block, width) ?? unknown())),
    0,
  );
  return lines * block.lineHeight;
}

const FONT = /^(\S+) (\S+) (\S+) (.+)$/;

/** The text in runs of one style each, one list for each part between line breaks. */
function runsOf(nodes: readonly MarkdownNode[], block: TextBlock, inline: Map<string, Inline>): Run[][] {
  const [, style, weight, size, family] = FONT.exec(block.font) as unknown as [string, string, string, string, string];
  const parts: Run[][] = [[]];
  const add = (node: MarkdownNode, face: Face, extra: number): void => {
    if (node.type === "break") return void parts.push([]);
    const own = inline.get(node.type);
    if (!own && node.type !== "text") unknown();
    const now = own ? { ...face, ...own.set } : face;
    const pad = extra + (own?.extra ?? 0);
    if (node.children) return node.children.forEach((child) => add(child, now, pad));
    if (!node.value) return;
    parts.at(-1)!.push({
      text: node.value,
      font: `${now.style} ${now.weight} ${now.size} ${now.family}`,
      letterSpacing: px(now.spacing),
      ...(pad && { extraWidth: pad }),
    });
  };
  const face = { style, weight, size, family, spacing: `${block.letterSpacing}px` };
  for (const node of nodes) add(node, face, 0);
  return parts;
}
