import { agentMark, type MarkShape } from "@veynode/protocol/agent-marks";
import { crc32, deflateSync } from "node:zlib";

import { fill, outlinesOf } from "./fill-path";

/** In points, and how many pixels each has, for sharp screens. */
const SIDE = 50;
const BADGE_SIDE = 28;
const DENSITY = 3;

/** The arrow that agents have on web pages too (AgentPointer.tsx), in the units of its icon; the third corner goes in. */
const CORNERS = [
  [4.54, 4.54],
  [20.3, 11],
  [12.9, 12.95],
  [11, 20.3],
] as const;
/** From the lines between these: how far its colour goes, which rounds the corners, and how far the white around it. */
const COLOR_TO = 0.5;
const RIM_TO = 2;
/** The shadow is a little lower, and gone this far from the lines. */
const SHADOW = { down: 0.8, to: 5, dark: 0.3 };
/** Points for a unit of the icon, and where the icon begins in the picture: the shadow needs room. */
const SCALE = 28 / 24;
const ROOM = 2;

/** Where the middle of the white disc with the agent's mark is, and how large both are, in points. */
const DISC_AT = [32.7, 35] as const;
const RADIUS = 11;
const DISC_SHADOW = { down: 0.5, to: 3, dark: 0.25 };
const MARK = 14;
/** What an agent's own mark has in the colour of the text. */
const INK = "#15171c";
/** That of an agent without one: the head of a robot. */
const ROBOT: Drawing = {
  box: [0, 0, 24, 24],
  shapes: [
    {
      path: "M7 8h4V5H8V3h5v5h4a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3zM8 12v3h2v-3zM14 12v3h2v-3zM1 13h2v2H1zM21 13h2v2h-2z",
    },
  ],
};

/** Where it points, from its upper left, as agent-desktop wants it. */
export const POINTER_TIP = [4.2, 4.2].map((at) => (at * SCALE + ROOM).toFixed(1)).join();

/** `box`: what of it is seen, as the viewBox of an SVG. `isWound`: it is filled by the rule "nonzero". */
type Drawing = {
  box: [number, number, number, number];
  shapes: (MarkShape & { opacity?: number; isWound?: boolean })[];
};
type Color = [number, number, number];

const partsOf = (color: string) => [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)) as Color;
const within = (part: number) => Math.min(Math.max(part, 0), 1);
/** How much of a pixel is covered that is so far inside an edge, in points. */
const edge = (far: number) => within(far * DENSITY + 0.5);

/** An agent's pointer as a PNG, with the agent's mark beside it. `color`: as #rrggbb. `icon`: its own, as a data URL. */
export function pointerPicture(color: string, agent?: string, icon?: string): Buffer {
  const picture = new Picture(SIDE);
  const arrow = (x: number, y: number) => fromArrow((x - ROOM) / SCALE, (y - ROOM) / SCALE);
  picture.shadow(arrow, { ...SHADOW, down: SHADOW.down * SCALE });
  picture.draw([255, 255, 255], (x, y) => edge((RIM_TO - arrow(x, y)) * SCALE));
  picture.draw(partsOf(color), (x, y) => edge((COLOR_TO - arrow(x, y)) * SCALE));
  drawBadge(picture, DISC_AT, agent, icon);
  return picture.png();
}

/** Only the mark on its white disc, in the middle of a square. */
export function badgePicture(agent?: string, icon?: string): Buffer {
  const picture = new Picture(BADGE_SIDE);
  drawBadge(picture, [BADGE_SIDE / 2, BADGE_SIDE / 2], agent, icon);
  return picture.png();
}

type Place = readonly [number, number];
function drawBadge(picture: Picture, at: Place, agent: string | undefined, icon: string | undefined): void {
  const disc = (x: number, y: number) => Math.hypot(x - at[0], y - at[1]) - RADIUS;
  picture.shadow(disc, DISC_SHADOW);
  picture.draw([255, 255, 255], (x, y) => edge(-disc(x, y)));
  const known = agentMark(agent);
  picture.mark(known ? { box: [0, 0, 24, 24], shapes: known } : (drawingOf(icon) ?? ROBOT), at);
}

/**
 * An icon of the Marketplace, as far as it is made of paths alone, as most are. They have one colour, that of the text.
 * Undefined for any other: half of one would be the mark of nobody.
 */
function drawingOf(icon: string | undefined): Drawing | undefined {
  const [head = "", data = ""] = icon?.split(",", 2) ?? [];
  if (!head.startsWith("data:image/svg+xml")) return undefined;
  const svg = head.endsWith(";base64") ? Buffer.from(data, "base64").toString() : decodeURIComponent(data);
  const tags = [...svg.matchAll(/<([a-z][\w:]*)([^>]*)>/gi)].map(([, name = "", said = ""]) => ({ name, said }));
  const valueOf = (said: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(said)?.[1];
  const [root, ...inside] = tags;
  const box =
    root &&
    valueOf(root.said, "viewBox")
      ?.trim()
      .split(/[\s,]+/)
      .map(Number);
  if (box?.length !== 4 || !box.every(Number.isFinite) || !(box[2]! > 0 && box[3]! > 0)) return undefined;
  const isPlain = ({ name, said }: (typeof tags)[number]) =>
    name === "title" || (name === "path" && !/\s(transform|stroke|style|class|clip-path|mask)\s*=/.test(said));
  if (inside.length === 0 || !inside.every(isPlain)) return undefined;
  const shapes = inside.flatMap(({ said }) => {
    const path = valueOf(said, "d");
    if (path === undefined || (valueOf(said, "fill") ?? valueOf(root!.said, "fill")) === "none") return [];
    const isWound = (valueOf(said, "fill-rule") ?? valueOf(root!.said, "fill-rule")) !== "evenodd";
    return [{ path, isWound, opacity: Number(valueOf(said, "opacity") ?? 1) }];
  });
  try {
    for (const { path } of shapes) outlinesOf(path);
  } catch {
    return undefined;
  }
  return shapes.length > 0 ? { box: box as Drawing["box"], shapes } : undefined;
}

/** Red, green, blue and how solid each pixel is, the last from 0 to 1. What is drawn comes over what is there. */
class Picture {
  readonly #side: number;
  readonly #pixels: Float64Array;

  /** `side`: in points. */
  constructor(side: number) {
    this.#side = side * DENSITY;
    this.#pixels = new Float64Array(this.#side ** 2 * 4);
  }

  /** `far`: how far a place is from what has the shadow. */
  shadow(far: (x: number, y: number) => number, { down, to, dark }: typeof SHADOW): void {
    this.draw([0, 0, 0], (x, y) => dark * (1 - within(far(x, y - down) / to)) ** 2);
  }

  /** `covers`: how much of a place is covered, in points. */
  draw(color: Color, covers: (x: number, y: number) => number): void {
    for (let y = 0; y < this.#side; y++)
      for (let x = 0; x < this.#side; x++) this.#put(x, y, color, covers((x + 0.5) / DENSITY, (y + 0.5) / DENSITY));
  }

  mark({ box: [left, top, width, height], shapes }: Drawing, at: Place): void {
    const scale = (MARK * DENSITY) / Math.max(width, height);
    const fromX = at[0] * DENSITY - (left + width / 2) * scale;
    const fromY = at[1] * DENSITY - (top + height / 2) * scale;
    for (const { path, paint = INK, opacity = 1, isWound = false } of shapes) {
      const outlines = outlinesOf(path).map((outline) =>
        outline.map(([x, y]): [number, number] => [x * scale + fromX, y * scale + fromY]),
      );
      const covered = fill(outlines, this.#side, !isWound);
      const colorAt = painterOf(paint);
      for (const [i, part] of covered.entries()) {
        if (part === 0) continue;
        const [x, y] = [i % this.#side, Math.floor(i / this.#side)];
        const { color, solid } = colorAt((x + 0.5 - fromX) / scale, (y + 0.5 - fromY) / scale);
        this.#put(x, y, color, part * solid * opacity);
      }
    }
  }

  #put(x: number, y: number, color: Color, solid: number): void {
    if (solid <= 0) return;
    const at = (y * this.#side + x) * 4;
    const under = this.#pixels[at + 3]! * (1 - solid);
    for (const [i, part] of color.entries())
      this.#pixels[at + i] = (part * solid + this.#pixels[at + i]! * under) / (solid + under);
    this.#pixels[at + 3] = solid + under;
  }

  png(): Buffer {
    // Each line begins with how it is packed: not at all.
    const line = 1 + this.#side * 4;
    const lines = Buffer.alloc(this.#side * line);
    for (const [i, part] of this.#pixels.entries()) {
      const across = i % (this.#side * 4);
      lines[Math.floor(i / (this.#side * 4)) * line + 1 + across] = Math.round(i % 4 === 3 ? part * 255 : part);
    }
    const head = Buffer.alloc(13);
    head.writeUInt32BE(this.#side, 0);
    head.writeUInt32BE(this.#side, 4);
    // Eight bits for each of red, green, blue and how solid it is.
    head.set([8, 6], 8);
    const density = Buffer.alloc(9);
    const inMetre = Math.round((72 / 0.0254) * DENSITY);
    density.writeUInt32BE(inMetre, 0);
    density.writeUInt32BE(inMetre, 4);
    density[8] = 1;
    return Buffer.concat([
      Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
      chunk("IHDR", head),
      chunk("pHYs", density),
      chunk("IDAT", deflateSync(lines)),
      chunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

function painterOf(paint: NonNullable<MarkShape["paint"]>): (x: number, y: number) => { color: Color; solid: number } {
  if (typeof paint === "string") {
    const color = partsOf(paint);
    return () => ({ color, solid: 1 });
  }
  const [fromX, fromY] = paint.from;
  const [wayX, wayY] = [paint.to[0] - fromX, paint.to[1] - fromY];
  const stops = paint.stops.map(({ at, color, opacity = 1 }) => ({ at, color: partsOf(color), solid: opacity }));
  return (x, y) => {
    const at = within(((x - fromX) * wayX + (y - fromY) * wayY) / (wayX ** 2 + wayY ** 2));
    const before = stops.findLast((stop) => stop.at <= at) ?? stops[0]!;
    const after = stops.find((stop) => stop.at > at) ?? before;
    const part = after === before ? 0 : (at - before.at) / (after.at - before.at);
    const mix = (a: number, b: number) => a + (b - a) * part;
    const color = before.color.map((one, i) => mix(one, after.color[i]!)) as Color;
    return { color, solid: mix(before.solid, after.solid) };
  };
}

function chunk(name: string, data: Buffer): Buffer {
  const named = Buffer.concat([Buffer.from(name, "latin1"), data]);
  const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  size.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(named));
  return Buffer.concat([size, named, sum]);
}

/** How far a point is from the lines of the arrow: less than nothing inside it. */
function fromArrow(x: number, y: number): number {
  let nearest = Number.POSITIVE_INFINITY;
  let isInside = false;
  for (const [i, [ax, ay]] of CORNERS.entries()) {
    const [bx, by] = CORNERS[(i + 1) % CORNERS.length]!;
    const [dx, dy] = [bx - ax, by - ay];
    const part = within(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
    nearest = Math.min(nearest, Math.hypot(x - ax - part * dx, y - ay - part * dy));
    if (ay > y !== by > y && x < ax + ((y - ay) * dx) / dy) isInside = !isInside;
  }
  return isInside ? -nearest : nearest;
}
