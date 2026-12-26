type Point = [number, number];

/** How many numbers each command of an SVG path takes. */
const TAKES: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
/** Lines for a curve: enough for an icon. */
const PIECES = 12;
/** Each pixel is looked at in so many places, down and across. */
const LOOKS = 4;

/** The outlines of an SVG path. It throws for one that is not written right. */
export function outlinesOf(path: string): Point[][] {
  const outlines: Point[][] = [];
  let [x, y, startX, startY] = [0, 0, 0, 0];
  /** Where a smooth curve goes on from: the last handle, and of which kind of curve it was. */
  let handle: { of: string; at: Point } | undefined;
  let line: Point[] | undefined;
  const to = (at: Point) => {
    if (!line) outlines.push((line = [[x, y]]));
    line.push(at);
    [x, y] = at;
  };
  const curve = (handles: Point[], end: Point) => {
    const points: Point[] = [[x, y], ...handles, end];
    for (let i = 1; i <= PIECES; i++) to(along(points, i / PIECES));
  };
  for (const [, letter = "", rest = ""] of path.matchAll(/([a-z])([^a-df-z]*)/gi)) {
    let kind = letter.toUpperCase();
    const isRelative = letter !== kind;
    const takes = TAKES[kind];
    if (takes === undefined) throw new Error(`No such command in a path: ${letter}`);
    const numbers = numbersOf(rest, kind === "A");
    if (takes === 0 ? numbers.length > 0 : numbers.length === 0 || numbers.length % takes > 0)
      throw new Error(`Not the numbers that ${letter} takes in a path`);
    for (let from = 0; from === 0 || from < numbers.length; from += takes || 1) {
      const own = numbers.slice(from, from + takes);
      const [baseX, baseY] = isRelative ? [x, y] : [0, 0];
      const at = (i: number): Point => [own[i]! + baseX, own[i + 1]! + baseY];
      const smooth = (of: string): Point => (handle?.of === of ? [2 * x - handle.at[0], 2 * y - handle.at[1]] : [x, y]);
      let next: typeof handle;
      if (kind === "M") {
        [x, y] = [startX, startY] = at(0);
        line = undefined;
        // More numbers after it are lines.
        kind = "L";
      } else if (kind === "L") to(at(0));
      else if (kind === "H") to([own[0]! + baseX, y]);
      else if (kind === "V") to([x, own[0]! + baseY]);
      else if (kind === "C" || kind === "S") {
        const first = kind === "C" ? at(0) : smooth("C");
        const second = at(takes - 4);
        curve([first, second], at(takes - 2));
        next = { of: "C", at: second };
      } else if (kind === "Q" || kind === "T") {
        const middle = kind === "Q" ? at(0) : smooth("Q");
        curve([middle], at(takes - 2));
        next = { of: "Q", at: middle };
      } else if (kind === "A") for (const point of arc([x, y], own, at(5))) to(point);
      else {
        [x, y] = [startX, startY];
        line = undefined;
      }
      handle = next;
    }
  }
  return outlines;
}

/** Those of an arc need no space around its two flags: "a1 1 0 01.5.5". */
function numbersOf(text: string, isArc: boolean): number[] {
  const numbers: number[] = [];
  const number = /[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/iy;
  const flag = /[\s,]*([01])/y;
  let at = 0;
  while (/[^\s,]/.test(text.slice(at))) {
    const next = isArc && [3, 4].includes(numbers.length % 7) ? flag : number;
    next.lastIndex = at;
    const found = next.exec(text);
    if (!found) throw new Error("Not a number in a path");
    numbers.push(Number(found[1]));
    at = next.lastIndex;
  }
  return numbers;
}

/** Where a curve with these handles is after that part of the way. */
function along(points: Point[], part: number): Point {
  if (points.length === 1) return points[0]!;
  const between = points.slice(1).map(([x, y], i): Point => {
    const [fromX, fromY] = points[i]!;
    return [fromX + (x - fromX) * part, fromY + (y - fromY) * part];
  });
  return along(between, part);
}

/** As the appendix of SVG on arcs has it. */
function arc(
  [x1, y1]: Point,
  [wide = 0, high = 0, turn = 0, isLarge, isClockwise]: number[],
  [x2, y2]: Point,
): Point[] {
  let [rx, ry] = [Math.abs(wide), Math.abs(high)];
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const [halfX, halfY] = [(x1 - x2) / 2, (y1 - y2) / 2];
  const [x, y] = [cos * halfX + sin * halfY, cos * halfY - sin * halfX];
  const tooFar = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2);
  if (tooFar > 1) [rx, ry] = [rx * tooFar, ry * tooFar];
  const below = (rx * y) ** 2 + (ry * x) ** 2;
  const by = Math.sqrt(Math.max((rx * ry) ** 2 - below, 0) / below) * (isLarge === isClockwise ? -1 : 1);
  const [cx, cy] = [(by * rx * y) / ry, (-by * ry * x) / rx];
  const begin = Math.atan2((y - cy) / ry, (x - cx) / rx);
  let sweep = Math.atan2((-y - cy) / ry, (-x - cx) / rx) - begin;
  if (isClockwise && sweep < 0) sweep += 2 * Math.PI;
  if (!isClockwise && sweep > 0) sweep -= 2 * Math.PI;
  return Array.from({ length: PIECES }, (_, i): Point => {
    if (i === PIECES - 1) return [x2, y2];
    const angle = begin + (sweep * (i + 1)) / PIECES;
    const [alongX, alongY] = [rx * Math.cos(angle) + cx, ry * Math.sin(angle) + cy];
    return [cos * alongX - sin * alongY + (x1 + x2) / 2, sin * alongX + cos * alongY + (y1 + y2) / 2];
  });
}

/** How much of each pixel of a square is inside, from 0 to 1, line by line. The outlines are in its pixels. */
export function fill(outlines: Point[][], side: number, isEvenOdd: boolean): Float32Array {
  const covered = new Float32Array(side * side);
  for (let look = 0; look < side * LOOKS; look++) {
    const y = (look + 0.5) / LOOKS;
    const crossings: { x: number; way: number }[] = [];
    for (const outline of outlines)
      for (const [i, [ax, ay]] of outline.entries()) {
        const [bx, by] = outline[(i + 1) % outline.length]!;
        if (ay > y !== by > y) crossings.push({ x: ax + ((y - ay) * (bx - ax)) / (by - ay), way: by > ay ? 1 : -1 });
      }
    crossings.sort((a, b) => a.x - b.x);
    let winding = 0;
    for (const [i, { x, way }] of crossings.entries()) {
      winding += isEvenOdd ? 1 : way;
      const end = crossings[i + 1]?.x;
      if (end === undefined || (isEvenOdd ? winding % 2 === 0 : winding === 0)) continue;
      const row = Math.floor(look / LOOKS) * side;
      for (let at = Math.max(Math.floor(x), 0); at < Math.min(end, side); at++)
        covered[row + at]! += Math.max(Math.min(end, at + 1) - Math.max(x, at), 0) / LOOKS;
    }
  }
  return covered;
}
