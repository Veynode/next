import type { ReactNode } from "react";
import { heightOf, type Sample } from "./sample";
import { blockOf, linesOf, px, roomIn, type Run, styleOf, type TextBlock, widthOf, WORDS } from "./text";

/** What the heights need of a Markdown tree. Those of remark (mdast) are such. */
export interface MarkdownNode {
  readonly type: string;
  readonly value?: string | undefined;
  readonly children?: readonly MarkdownNode[] | undefined;
  readonly depth?: number | undefined;
  readonly ordered?: boolean | null | undefined;
  readonly spread?: boolean | null | undefined;
  readonly checked?: boolean | null | undefined;
  readonly lang?: string | null | undefined;
  /** Of a table's cell: it stays in one line, however wide that is. */
  readonly whole?: boolean | undefined;
}

const INLINE = "sample **sample** *sample* ~~sample~~ `sample` [sample](https://example.com/)";
/** With a language, which may be written over it, and without one. */
const CODE = "```ts\nsample\nsample\n```\n\n```\nsample\nsample\n```";
const LISTS = "- sample\n- sample\n- sample\n\n1. sample\n2. sample\n3. sample";

/** One of each block, also inside a list and a quote. What is not in here is drawn to know its height. */
const SAMPLE = [
  WORDS,
  INLINE,
  `# ${INLINE}`,
  ...[2, 3, 4, 5, 6].map((depth) => `${"#".repeat(depth)} sample`),
  // Before a list a paragraph may have other margins, and the first one may too: so it takes three to know it.
  "sample",
  "- sample\n- sample\n- sample",
  "1. sample\n2. sample\n3. sample",
  "* [ ] sample\n* sample",
  ["+ sample", "sample", "sample", LISTS, "> sample", CODE].join("\n\n").replace(/\n(?=.)/g, "\n  "),
  [WORDS, "sample", "sample", LISTS, CODE].join("\n\n").replace(/^/gm, "> "),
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
  /** Below it, where a list comes next. */
  beforeList?: number;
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
  readonly code?: Code;
  readonly table?: Table;
  readonly height?: number;
}

type Blocks = Map<string, Reading>;

interface Code {
  /** How high it is with this many lines, and the most it gets. */
  readonly height: number;
  readonly lines: number;
  readonly most: number;
  /** How much less wide its lines are than what it is in. */
  readonly inset: number;
  readonly font: TextBlock;
}

interface Table {
  readonly around: number;
  /** Rows of one line each. */
  readonly head: number;
  /** Borders between rows are shared: the last row has its own. */
  readonly row: number;
  readonly last: number;
  /** How much less wide it is than what it is in. */
  readonly inset: number;
  readonly th: TextBlock;
  readonly td: TextBlock;
  /** The most room a cell's words get in a column that is as wide as what is in it. */
  readonly most: number;
  /** The least that the last column takes. */
  readonly least: number;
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
  node.type === "heading"
    ? `heading${node.depth}`
    : node.type === "list"
      ? node.ordered
        ? "ol"
        : "ul"
      : node.type === "code" && !node.lang
        ? "code without a language"
        : node.type;
const isBlock = (node: MarkdownNode): boolean => node.type !== "definition";
const isLoose = (list: MarkdownNode): boolean => !!list.spread || !!list.children?.some((item) => item.spread);

/**
 * For rows of Markdown: paragraphs, headings, lists, quotes, code, rules and tables. For anything else the
 * height is `undefined`, and the list draws the row to know.
 *
 * Long lines of code wrap. In a table each column is as wide as what is in it, up to the `max-width` of the
 * element that its words are in, and only the last one has the rest of the width, or its `min-width`. A cell that is
 * `whole` is as wide as it is.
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
    if (before && nodes[i + 1]?.type === "list") before.edges.beforeList = margin(el, "Bottom");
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
    else if (node.type === "code") blocks.set(kind, { edges, code: readCode(node, el) });
    else if (kind === "table") blocks.set(kind, { edges, table: readTable(el) });
    else if (kind === "thematicBreak") blocks.set(kind, { edges, height: outerHeight(el) });
    // A paragraph that flows on in the line of the one before is not one we know.
    else if (getComputedStyle(el).display === "block") blocks.set(kind, { edges, text: blockOf(el) });
  });
  return blocks;
}

/** The room it takes in its line. */
const roomOf = (el: HTMLElement): number => {
  const css = getComputedStyle(el);
  if (css.position === "absolute") return 0;
  return el.offsetWidth + px(css.marginLeft) + px(css.marginRight);
};

function readCode(node: MarkdownNode, el: Element): Code {
  const pre = el.querySelector("pre") ?? el;
  let area: Element = pre;
  while (area !== el && getComputedStyle(area).maxHeight === "none") area = area.parentElement!;
  const most = parseFloat(getComputedStyle(area).maxHeight);
  const height = outerHeight(el);
  const font = { ...blockOf(pre), ...styleOf(getComputedStyle(pre.querySelector("code") ?? pre)) };
  if (font.whiteSpace !== "pre-wrap") throw new Error("virtual-list: code in a sample has to wrap");
  return {
    height,
    lines: node.value!.split("\n").length,
    most: Number.isNaN(most) ? Infinity : height + most - outerHeight(area),
    inset: roomIn(el.parentElement!) - font.inside,
    font,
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
  const most = parseFloat(getComputedStyle(first!.cells[0]!.firstElementChild ?? first!.cells[0]!).maxWidth);
  return {
    around: outerHeight(el) - head!.height - 2 * first!.height - last!.height,
    head: head!.height,
    row: first!.height,
    last: last!.height,
    // Not from the table's own width: on a narrow page the sample's may already be wider than its room.
    inset: roomIn(el.parentElement!) - roomIn(table.parentElement!),
    th: blockOf(head!.cells[0]!),
    td: blockOf(first!.cells[0]!),
    most: Number.isNaN(most) ? Infinity : most,
    least: px(getComputedStyle(first!.cells[1]!).minWidth),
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
    const next = nodes[i + 1];
    const { bottom: other, beforeList = other, last } = reading.edges;
    const below = next === undefined ? last : next.type === "list" ? beforeList : other;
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
      const box = typeof li.checked === "boolean" ? (inner.get("box") ?? unknown()).height! : 0;
      if (content.length === 0 || (box && !/^(text|paragraph)$/.test(content[0]!.type))) unknown();
      const one = framed(stack(content, inner, inside, inline, box ? { width: box } : undefined), item.frame!);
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
  if (reading.code) return flat(codeHeight(node.value ?? "", reading.code, width));
  if (reading.table) return flat(tableHeight(node, reading.table, width, inline));
  return flat(reading.height ?? unknown());
}

/** Margins leave a block that has no padding or border on that side. */
const framed = ({ top, height, bottom }: Box, { before, after }: Frame): Box => ({
  top: before ? 0 : top,
  height: height + (before && before + top) + (after && after + bottom),
  bottom: after ? 0 : bottom,
});

function codeHeight(value: string, { height, lines, most, inset, font }: Code, width: number): number {
  const heightAt = (count: number) => height + (count - lines) * font.lineHeight;
  // So many lines that it does not matter whether some of them wrap.
  if (heightAt(value.split("\n").length) >= most) return most;
  // Tabs before a line are as wide as their spaces.
  const text = value.replace(/^[ \t]+/gm, (indent) => {
    let column = 0;
    for (const char of indent) column += char === "\t" ? font.tabSize - (column % font.tabSize) : 1;
    return " ".repeat(column);
  });
  // Without any code it is one line high.
  return Math.min(most, heightAt(linesOf([{ text: text || " ", ...font }], font, width - inset) ?? unknown()));
}

function tableHeight(node: MarkdownNode, table: Table, width: number, inline: Map<string, Inline>): number {
  const rows = node.children!.map((row, i) => ({ cells: row.children ?? [], block: i === 0 ? table.th : table.td }));
  const [head, ...others] = rows;
  if (!head || others.length === 0) return unknown();
  const wide = (cell: MarkdownNode | undefined, block: TextBlock) =>
    Math.min(cell?.whole ? Infinity : table.most, widthOf(runsOf(cell?.children ?? [], block, inline)[0]!, block));
  const [pad, lastPad] = table.pads as [{ th: number; td: number }, { th: number; td: number }];
  const end = head.cells.length - 1;
  let first = 0;
  for (let column = 0; column < end; column++)
    first += Math.max(...rows.map(({ cells, block }, i) => wide(cells[column], block) + (i === 0 ? pad.th : pad.td)));
  const last = Math.max(
    width - table.inset - first,
    table.least,
    wide(head.cells[end], table.th) + lastPad.th,
    ...others.map(({ cells, block }) => (cells[end]?.whole ? wide(cells[end], block) + lastPad.td : 0)),
  );
  // How much higher than a row of one line.
  const more = ({ cells, block }: (typeof rows)[number], i: number) => {
    const heights = head.cells.map((_, column) =>
      textHeight(
        cells[column]?.children ?? [],
        block,
        cells[column]?.whole ? Infinity : column === end && i > 0 ? last - lastPad.td : table.most,
        inline,
      ),
    );
    return Math.max(...heights) - block.lineHeight;
  };
  return rows.reduce(
    (sum, row, i) => sum + more(row, i),
    table.around + table.head + (others.length - 1) * table.row + table.last,
  );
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
