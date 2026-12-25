/**
 * The screen of another computer, which can be used: a Mac as macOS draws it, or Ubuntu. Laid out in 1600 × 1000, drawn
 * in 1920 × 1200. The icons and the pictures behind are the systems' own (`/walls/`, see README).
 */
export type Desk = ReturnType<typeof makeDesk>;
type Win = {
  id: string;
  app: string;
  x: number;
  y: number;
  w: number;
  h: number;
  head: number;
  r: number;
  open: boolean;
  draw: (w: Win) => void;
  bar: (w: Win, top: boolean) => void;
  press?: (x: number, y: number) => void;
  wheel?: (n: number) => void;
  close: (x: number, y: number) => boolean;
  mini: (x: number, y: number) => boolean;
  gone?: Gone;
};
/** On its way into the Dock, or there: `at` from 0 (a window) to 1. `slot`: how much of its place in the Dock there is. */
type Gone = { at: number; to: 0 | 1; slot: number; look: HTMLCanvasElement };
const MONO = "'SF Mono',ui-monospace,Menlo,monospace",
  UBUNTU = "Ubuntu,'Noto Sans',system-ui,sans-serif",
  UBUNTU_MONO = "'Ubuntu Mono','Ubuntu Sans Mono',Menlo,monospace",
  FACE = "-apple-system,system-ui,sans-serif";
const SIGNS = [
  "apple",
  "wifi",
  "battery",
  "search",
  "switches",
  "sidebar",
  "left",
  "right",
  "reload",
  "share",
  "plus",
  "tabs",
  "write",
  "trash",
  "list",
  "folder",
  "text",
  "check",
  "more",
];
const pictures = new Map<string, HTMLImageElement>(),
  /** It is fetched by `load`, once a desktop is looked at. */
  picture = (name: string) => {
    let one = pictures.get(name);
    if (!one) pictures.set(name, (one = new Image()));
    return one;
  },
  load = async () => {
    for (const [name, one] of pictures) if (!one.src) one.src = `/walls/${name}`;
    await Promise.all([...pictures.values()].map((one) => one.decode().catch(() => {})));
  };
export function makeDesk(kind: "linux" | "mini" | "mac", onChange: () => void) {
  const canvas = document.createElement("canvas");
  canvas.width = 1920;
  canvas.height = 1200;
  let c = canvas.getContext("2d")!;
  c.scale(1.2, 1.2);
  const linux = kind === "linux",
    UI = linux ? UBUNTU : FACE,
    BAR = linux ? 27 : kind === "mac" ? 38 : 30;
  const wall = picture(linux ? "ubuntu.jpg" : kind === "mac" ? "macbook.webp" : "mini.webp"),
    icons = picture(linux ? "ubuntu.webp" : "dock.webp"),
    signs = picture("signs.png");
  /** The picture behind, blurred, for what is of glass. And the signs in a colour. */
  const mist = document.createElement("canvas"),
    tints = new Map<string, HTMLCanvasElement>();
  mist.width = 64;
  mist.height = 40;
  let at = { x: 0.5, y: 0.5 },
    drag: { w: Win; dx: number; dy: number } | undefined,
    reminded = false,
    hasPointer = false,
    place = 0,
    scroll = 0,
    queued = false;
  let note = "Tides for Sunday\nLow water 12:58, good for the reef walk.\nBring the long lens.";
  const home = linux ? "~/tide-sync" : kind === "mac" ? "tidebook" : "tidebook-android",
    PROMPT = linux ? `mara@linux-box:${home}$ ` : `mara@${kind === "mac" ? "macbook-pro" : "mac-mini"} ${home} % `;
  const lines = linux
    ? [
        `${PROMPT}bun run import`,
        "$ bun import.ts stations.csv",
        "semaphore         8760 rows",
        "port-noarlunga    8760 rows",
        "victor-harbor     8760 rows",
        "Done in 11.4s",
        PROMPT,
      ]
    : [
        "Last login: Thu Dec 24 09:12:47 on ttys001",
        ...(kind === "mac"
          ? [
              `${PROMPT}bun test`,
              "bun test v1.4.2",
              "",
              " 42 pass",
              " 0 fail",
              "Ran 42 tests across 6 files. [118.00ms]",
            ]
          : [
              `${PROMPT}./gradlew assembleDebug`,
              "",
              "> Task :app:compileDebugKotlin",
              "> Task :app:packageDebug",
              "",
              "BUILD SUCCESSFUL in 18s",
              "34 actionable tasks: 6 executed, 28 up-to-date",
            ]),
        PROMPT,
      ];

  const box = (x: number, y: number, w: number, h: number, r: number | number[], fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };
  const text = (s: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = "left") => {
    c.font = font;
    c.fillStyle = fill;
    c.textAlign = align;
    c.fillText(s, x, y);
    return c.measureText(s).width;
  };
  const circle = (x: number, y: number, r: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  };
  const stroke = (points: number[][], color: string, width = 1.6) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = c.lineJoin = "round";
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x!, y!) : c.moveTo(x!, y!)));
    c.stroke();
  };
  /** One of the system's symbols, its middle at x, y. */
  const sign = (name: string, x: number, y: number, size: number, color: string) => {
    if (!signs.naturalWidth) return;
    let one = tints.get(color);
    if (!one) {
      one = document.createElement("canvas");
      one.width = signs.naturalWidth;
      one.height = 64;
      const t = one.getContext("2d")!;
      t.drawImage(signs, 0, 0);
      t.globalCompositeOperation = "source-in";
      t.fillStyle = color;
      t.fillRect(0, 0, one.width, 64);
      tints.set(color, one);
    }
    c.drawImage(one, SIGNS.indexOf(name) * 64, 0, 64, 64, x - size / 2, y - size / 2, size, size);
  };
  const glass = (x: number, y: number, w: number, h: number, r: number, veil: string) => {
    c.save();
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.clip();
    c.drawImage(mist, x / 25, y / 25, w / 25, h / 25, x, y, w, h);
    c.fillStyle = veil;
    c.fillRect(x, y, w, h);
    c.restore();
    c.strokeStyle = "#ffffff66";
    c.lineWidth = 1;
    c.beginPath();
    c.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, r);
    c.stroke();
  };
  const lights = (x: number, y: number, top: boolean) =>
    (top ? ["#ff5f57", "#febc2e", "#28c840"] : ["#c9c9cb", "#c9c9cb", "#c9c9cb"]).forEach((d, i) => {
      circle(x + i * 21, y, 6.7, d);
      c.strokeStyle = "#0000001f";
      c.lineWidth = 0.8;
      c.stroke();
    });
  /** The buttons of a window of Ubuntu's. */
  const yaru = (x: number, y: number, dark: boolean) => {
    const ink = dark ? "#fff" : "#3d3d3d";
    for (const i of [0, 1, 2]) circle(x + i * 32, y, 11, dark ? "#ffffff1c" : "#00000014");
    stroke(
      [
        [x - 4, y + 3.5],
        [x + 4, y + 3.5],
      ],
      ink,
      1.3,
    );
    c.strokeStyle = ink;
    c.lineWidth = 1.3;
    c.strokeRect(x + 28, y - 4, 8, 8);
    stroke(
      [
        [x + 60, y - 4],
        [x + 68, y + 4],
      ],
      ink,
      1.3,
    );
    stroke(
      [
        [x + 68, y - 4],
        [x + 60, y + 4],
      ],
      ink,
      1.3,
    );
  };

  const PLACES = ["Semaphore", "Port Noarlunga", "Victor Harbor"];
  const page = (w: Win) => {
    const x = w.x + 40,
      y = w.y + w.head - scroll,
      W = w.w - 80;
    c.fillStyle = "#eef5f3";
    c.fillRect(w.x, w.y + w.head, w.w, w.h - w.head);
    PLACES.forEach((p, i) => {
      box(x + i * 160, y + 24, 150, 36, 18, i === place ? "#0f4c4a" : "#ffffff");
      text(p, x + 75 + i * 160, y + 47.5, `600 15.500px ${UI}`, i === place ? "#fff" : "#10302f", "center");
    });
    text(
      ["High water at 6:42", "High water at 7:05", "High water at 5:51"][place]!,
      x - 2,
      y + 124,
      `700 47px ${UI}`,
      "#10302f",
    );
    text(
      ["Rising for another 2 hours", "Rising for another 3 hours", "Rising for another hour"][place]!,
      x,
      y + 156,
      `19px ${UI}`,
      "#4d6f6c",
    );
    c.save();
    c.beginPath();
    c.roundRect(x, y + 180, W, 210, 22);
    c.clip();
    c.fillStyle = "#0f4c4a";
    c.fillRect(x, y + 180, W, 210);
    const wave = (i: number) => y + 304 - Math.sin(i / 88 + place) * (46 + place * 7),
      along = () => {
        c.beginPath();
        for (let i = 0; i <= W; i += 5) c.lineTo(x + i, wave(i));
      };
    along();
    c.lineTo(x + W, y + 390);
    c.lineTo(x, y + 390);
    c.fillStyle = "#2b8a83";
    c.fill();
    along();
    c.strokeStyle = "#9fe3d6";
    c.lineWidth = 3.5;
    c.stroke();
    text("Now", x + 22, y + 212, `500 16px ${UI}`, "#fff");
    text("1.4 m", x + W - 22, y + 212, `500 16px ${UI}`, "#fff", "right");
    circle(x + 122, wave(122), 9.5, "#ff7a59");
    c.strokeStyle = "#fff";
    c.lineWidth = 3.5;
    c.stroke();
    c.restore();
    box(x, y + 406, W, 54, 14, reminded ? "#0f4c4a" : "#ff7a59");
    text(
      reminded ? "✓ You hear 30 minutes before" : "Remind me before low water",
      x + W / 2,
      y + 439,
      `600 18px ${UI}`,
      "#fff",
      "center",
    );
    box(x, y + 476, W, 138, 18, "#fff");
    [
      ["High", "6:42 am, 2.1 m"],
      ["Low", "12:58 pm, 0.4 m"],
      ["High", "7:10 pm, 1.9 m"],
    ].forEach(([a, b], i) => {
      if (i) {
        c.fillStyle = "#e3eeeb";
        c.fillRect(x, y + 476 + i * 46, W, 1);
      }
      text(a!, x + 20, y + 505 + i * 46, `17px ${UI}`, "#10302f");
      text(b!, x + W - 20, y + 505 + i * 46, `600 17px ${UI}`, "#10302f", "right");
    });
  };
  const tide: Win = {
    id: "tide",
    app: linux ? "Firefox" : "Safari",
    x: 640,
    y: linux ? 66 : 84,
    w: 860,
    h: linux ? 730 : 700,
    head: linux ? 82 : 52,
    r: linux ? 12 : 22,
    open: false,
    draw: page,
    bar: (w, top) => {
      const { x, y } = w,
        R = x + w.w;
      if (linux) {
        c.fillStyle = "#ebebef";
        c.fillRect(x, y, w.w, 42);
        c.fillStyle = "#f9f9fb";
        c.fillRect(x, y + 42, w.w, 40);
        box(x + 46, y + 6, 210, 32, 6, "#fff");
        circle(x + 64, y + 22, 7, "#0f8f86");
        text("Tidebook", x + 80, y + 27, `13.500px ${UI}`, "#15141a");
        stroke(
          [
            [x + 238, y + 18],
            [x + 246, y + 26],
          ],
          "#5b5b66",
          1.3,
        );
        stroke(
          [
            [x + 246, y + 18],
            [x + 238, y + 26],
          ],
          "#5b5b66",
          1.3,
        );
        stroke(
          [
            [x + 16, y + 19],
            [x + 23, y + 26],
            [x + 30, y + 19],
          ],
          "#5b5b66",
        );
        sign("plus", x + 276, y + 22, 17, "#5b5b66");
        yaru(R - 86, y + 21, false);
        sign("left", x + 24, y + 62, 18, "#5b5b66");
        sign("right", x + 58, y + 62, 18, "#bbbbc4");
        sign("reload", x + 92, y + 62, 18, "#5b5b66");
        box(x + 120, y + 47, w.w - 190, 30, 5, "#f0f0f4");
        text("localhost", x + 138, y + 67, `14px ${UI}`, "#15141a");
        text(":4173", x + 138 + c.measureText("localhost").width, y + 67, `14px ${UI}`, "#5b5b66");
        for (const i of [0, 1, 2])
          stroke(
            [
              [R - 40, y + 56 + i * 6],
              [R - 24, y + 56 + i * 6],
            ],
            "#5b5b66",
            1.5,
          );
        c.fillStyle = "#cccccf";
        c.fillRect(x, y + 81, w.w, 1);
      } else {
        c.fillStyle = "#fbfbfc";
        c.fillRect(x, y, w.w, 52);
        lights(x + 24, y + 26, top);
        const ink = top ? "#3c3c40" : "#b4b4b8";
        for (const [a, b] of [
          [96, 40],
          [146, 76],
          [w.w - 144, 124],
        ]) {
          c.save();
          c.shadowColor = "#0000001a";
          c.shadowBlur = 6;
          c.shadowOffsetY = 1;
          box(x + a!, y + 9, b!, 34, 17, "#fff");
          c.restore();
        }
        sign("sidebar", x + 116, y + 26, 19, ink);
        sign("left", x + 166, y + 26, 19, ink);
        sign("right", x + 202, y + 26, 19, "#c4c4c8");
        const m = x + w.w / 2 + 10;
        box(m - 180, y + 9, 360, 34, 17, "#ededf0");
        text("localhost", m, y + 31, `500 14px ${UI}`, "#1d1d1f", "center");
        sign("reload", m + 160, y + 26, 15, "#77777c");
        sign("share", R - 122, y + 25, 19, ink);
        sign("plus", R - 82, y + 26, 18, ink);
        sign("tabs", R - 42, y + 26, 19, ink);
        c.fillStyle = "#0000000f";
        c.fillRect(x, y + 51, w.w, 1);
      }
    },
    close: (x, y) => (linux ? Math.hypot(x - 838, y - 21) < 14 : Math.hypot(x - 24, y - 26) < 13),
    mini: (x, y) => (linux ? Math.hypot(x - 774, y - 21) < 14 : Math.hypot(x - 45, y - 26) < 10),
    press: (x, y) => {
      y += scroll;
      if (y > 24 && y < 60) {
        const i = Math.floor((x - 40) / 160);
        if (i >= 0 && i < 3) place = i;
      } else if (y > 406 && y < 460) reminded = !reminded;
    },
    wheel: (n) => {
      scroll = Math.max(0, Math.min(linux ? 0 : 30, scroll - n * 26));
    },
  };
  const term: Win = {
    id: "term",
    app: "Terminal",
    x: linux ? 130 : 84,
    y: linux ? 84 : 92,
    w: linux ? 690 : 660,
    h: linux ? 400 : kind === "mac" ? 300 : 340,
    head: linux ? 44 : 30,
    r: linux ? 12 : 16,
    open: true,
    draw: (w) => {
      const size = linux ? 17 : 14.5,
        step = linux ? 21 : 18.5,
        font = `${size}px ${linux ? UBUNTU_MONO : MONO}`;
      c.fillStyle = linux ? "#300a24" : "#1e1e1e";
      c.fillRect(w.x, w.y + w.head, w.w, w.h - w.head);
      const seen = lines.slice(-Math.floor((w.h - w.head - 14) / step));
      let x = 0,
        y = 0;
      seen.forEach((l, i) => {
        x = w.x + (linux ? 10 : 8);
        y = w.y + w.head + 20 + i * step;
        if (linux && l.startsWith(PROMPT)) {
          const say = (s: string, color: string, bold = "") => (x += text(s, x, y, bold + font, color));
          say("mara@linux-box", "#26a269", "700 ");
          say(":", "#fff");
          say(home, "#5e95d8", "700 ");
          say(l.slice(PROMPT.length - 2), "#fff");
        } else x += text(l, x, y, font, /pass$|SUCCESSFUL/.test(l) ? "#32d74b" : "#f2f2f2");
      });
      c.fillStyle = linux ? "#fff" : "#9a9a9d";
      c.fillRect(x + 1, y - size * 0.8, size * 0.55, size * 1.08);
    },
    bar: (w, top) => {
      const { x, y } = w,
        R = x + w.w;
      if (linux) {
        c.fillStyle = "#2b2b2b";
        c.fillRect(x, y, w.w, 44);
        text(
          `mara@linux-box: ${home}`,
          x + w.w / 2 - 24,
          y + 27,
          `700 14.500px ${UI}`,
          top ? "#fff" : "#9b9b9b",
          "center",
        );
        box(x + 8, y + 7, 32, 30, 6, "#ffffff14");
        sign("plus", x + 24, y + 22, 16, "#ffffff");
        sign("search", R - 164, y + 22, 16, "#ffffff");
        for (const i of [0, 1, 2])
          stroke(
            [
              [R - 136, y + 17 + i * 5],
              [R - 123, y + 17 + i * 5],
            ],
            "#fff",
            1.5,
          );
        yaru(R - 88, y + 22, true);
      } else {
        c.fillStyle = "#1e1e1e";
        c.fillRect(x, y, w.w, 31);
        lights(x + 18, y + 16, top);
        const title = `${home} — -zsh — 80×${kind === "mac" ? 14 : 16}`,
          wide = text(title, x + w.w / 2 + 10, y + 21, `600 13px ${UI}`, top ? "#d6d6d8" : "#7c7c80", "center");
        sign("folder", x + w.w / 2 - wide / 2 - 4, y + 16, 15, "#62b8f6");
      }
    },
    close: (x, y) => (linux ? Math.hypot(x - 666, y - 22) < 14 : Math.hypot(x - 18, y - 16) < 12),
    mini: (x, y) => (linux ? Math.hypot(x - 602, y - 22) < 14 : Math.hypot(x - 39, y - 16) < 10),
  };
  const notes: Win = {
    id: "notes",
    app: "Notes",
    x: kind === "mac" ? 760 : 420,
    y: kind === "mac" ? 330 : 360,
    w: 740,
    h: 440,
    head: 52,
    r: 22,
    open: kind === "mac",
    draw: (w) => {
      const { x, y } = w;
      c.fillStyle = "#f6f6f7";
      c.fillRect(x, y, 240, w.h);
      c.fillStyle = "#fff";
      c.fillRect(x + 240, y, w.w - 240, w.h);
      c.fillStyle = "#0000001a";
      c.fillRect(x + 240, y, 1, w.h);
      const [title = "", ...rest] = note.split("\n"),
        cut = (s: string) => (s.length > 26 ? `${s.slice(0, 25)}…` : s);
      text("Today", x + 20, y + 78, `700 13px ${UI}`, "#1d1d1f");
      box(x + 10, y + 88, 220, 58, 10, "#ffdf80");
      text(cut(title) || "New Note", x + 22, y + 111, `600 14px ${UI}`, "#1d1d1f");
      text("9:38 AM", x + 22, y + 131, `12.500px ${UI}`, "#3a3a3c");
      text(cut(rest.find(Boolean) ?? "No additional text").slice(0, 18), x + 76, y + 131, `12.500px ${UI}`, "#77777a");
      text("December 23", x + 20, y + 176, `700 13px ${UI}`, "#1d1d1f");
      text("Station names", x + 22, y + 203, `600 14px ${UI}`, "#1d1d1f");
      text("Semaphore, Port Noar…", x + 22, y + 222, `12.500px ${UI}`, "#77777a");
      text("Reef walk", x + 22, y + 257, `600 14px ${UI}`, "#1d1d1f");
      text("Old shoes, two bottles", x + 22, y + 276, `12.500px ${UI}`, "#77777a");
      text("December 24, 2026 at 9:38 AM", x + 490, y + 74, `12px ${UI}`, "#98989c", "center");
      let end = 0;
      note.split("\n").forEach((l, i) => {
        end = text(l, x + 268, y + 108 + i * 25 + (i ? 4 : 0), i ? `16px ${UI}` : `700 23px ${UI}`, "#1d1d1f");
      });
      const n = note.split("\n").length - 1;
      c.fillStyle = "#e6a800";
      c.fillRect(x + 270 + end, y + 108 + n * 25 + (n ? 4 : 0) - 15, 2, 19);
    },
    bar: (w, top) => {
      const { x, y } = w,
        R = x + w.w,
        ink = top ? "#3c3c40" : "#b4b4b8";
      lights(x + 24, y + 26, top);
      sign("trash", x + 214, y + 26, 18, ink);
      sign("write", x + 266, y + 25, 19, ink);
      sign("text", x + 440, y + 26, 21, ink);
      sign("check", x + 484, y + 26, 20, ink);
      sign("share", R - 72, y + 25, 19, ink);
      sign("search", R - 30, y + 26, 17, ink);
    },
    close: (x, y) => Math.hypot(x - 24, y - 26) < 13,
    mini: (x, y) => Math.hypot(x - 45, y - 26) < 10,
  };
  const wins = linux ? [term, tide] : [term, notes, tide],
    top = () => wins.filter(({ open, gone }) => open && !gone).at(-1);

  /** What is in the dock, each with the window it opens. */
  const DOCK: (Win | undefined)[] = Array.from({ length: linux ? 8 : 12 });
  if (linux) [DOCK[0], DOCK[3]] = [tide, term];
  else [DOCK[2], DOCK[8], DOCK[9]] = [tide, notes, term];
  const SIZE = 56,
    STEP = 62,
    WIDE = 13 * STEP + 26;
  const dockAt = (i: number) =>
    linux ? { x: 4, y: BAR + 8 + i * 53 } : { x: left() + 12 + i * STEP + (i === 12 ? 12 + room() : 0), y: 921 };
  /** The windows in the Dock are before the bin, and it grows for them. */
  const docked: Win[] = [],
    room = () => docked.reduce((sum, { gone }) => sum + (gone?.slot ?? 0) * STEP, 0),
    left = () => 800 - (WIDE + room()) / 2;
  const slotAt = (w: Win) => {
    let x = left() + 12 + 12 * STEP + 12;
    for (const one of docked) {
      if (one === w) break;
      x += one.gone!.slot * STEP;
    }
    return linux
      ? { x: 27, y: dockAt(DOCK.indexOf(w)).y + 23, w: 8, h: 6 }
      : { x: x + 2, y: 921 + (SIZE - (52 * w.h) / w.w) / 2, w: 52, h: (52 * w.h) / w.w };
  };
  let slow = false,
    last = 0;
  /** The window as it is now, to be bent. */
  const look = (w: Win) => {
    const one = document.createElement("canvas"),
      on = c;
    one.width = w.w * 1.2;
    one.height = w.h * 1.2;
    c = one.getContext("2d")!;
    c.scale(1.2, 1.2);
    c.translate(-w.x, -w.y);
    face(w, true);
    c = on;
    return one;
  };
  const face = (w: Win, front: boolean) => {
    c.save();
    c.beginPath();
    c.roundRect(w.x, w.y, w.w, w.h, w.r);
    c.clip();
    w.draw(w);
    w.bar(w, front);
    c.restore();
  };
  const send = (w: Win, to: 0 | 1) => {
    if (!w.gone) {
      w.gone = { at: 0, to, slot: 0, look: look(w) };
      if (!linux) docked.push(w);
    }
    w.gone.to = to;
    last = performance.now();
    later();
  };
  /**
   * As into the neck of a bottle: first the lower edge runs to its place in the Dock and draws the sides after it, then
   * all of it slides down between them. Ubuntu's gets small and pale on its way instead.
   */
  const bend = (w: Win, { at, look }: Gone) => {
    const to = slotAt(w),
      soft = (t: number) => {
        t = Math.max(0, Math.min(1, t));
        return t * t * (3 - 2 * t);
      },
      mix = (a: number, b: number, t: number) => a + (b - a) * t;
    if (linux) {
      const t = 1 - (1 - at) ** 3;
      c.globalAlpha = 1 - t * t;
      c.drawImage(look, mix(w.x, to.x, t), mix(w.y, to.y, t), mix(w.w, to.w, t), mix(w.h, to.h, t));
      c.globalAlpha = 1;
      return;
    }
    const pull = soft(at / 0.42),
      slide = soft((at - 0.26) / 0.74),
      end = to.y + to.h,
      from = mix(w.y, to.y, slide),
      till = mix(w.y + w.h, end, pull),
      high = end - w.y;
    const side = (y: number, a: number, b: number) => mix(a, mix(a, b, pull), soft((y - w.y) / high));
    c.save();
    c.imageSmoothingQuality = "medium";
    for (let y = from; y < till; y++) {
      const v = (y - from) / (till - from),
        l = side(y, w.x, to.x),
        r = side(y, w.x + w.w, to.x + to.w);
      c.drawImage(look, 0, Math.min(look.height - 2, v * look.height), look.width, 1.5, l, y, r - l, 1.6);
    }
    c.restore();
  };
  /** How far they are since the last picture. With Shift it is slow, as on a Mac. */
  const step = () => {
    const now = performance.now(),
      dt = Math.min(50, now - last) / (slow ? 8 : 1);
    last = now;
    let moves = false;
    for (const w of wins) {
      const g = w.gone;
      if (!g) continue;
      const t = dt / (linux ? 250 : 520),
        d = dt / 300;
      g.at = Math.max(0, Math.min(1, g.at + (g.to ? t : -t)));
      g.slot = Math.max(0, Math.min(1, g.slot + (g.to || g.at > 0.35 ? d : -d)));
      if (!g.to && g.at === 0 && (g.slot === 0 || linux)) {
        delete w.gone;
        if (!linux) docked.splice(docked.indexOf(w), 1);
        moves = true;
      } else if (g.at !== g.to || (!linux && g.slot !== g.to)) moves = true;
    }
    if (moves) later();
  };
  const MENUS: Record<string, string[]> = {
    Safari: ["File", "Edit", "View", "History", "Bookmarks", "Window", "Help"],
    Terminal: ["Shell", "Edit", "View", "Window", "Help"],
    Notes: ["File", "Edit", "Format", "View", "Window", "Help"],
    Finder: ["File", "Edit", "View", "Go", "Window", "Help"],
  };
  const draw = () => {
    queued = false;
    step();
    const now = new Date(),
      day = now.toLocaleDateString("en-US", { weekday: "short" }),
      month = now.toLocaleDateString("en-US", { month: "short" }),
      front = top();
    if (wall.naturalWidth) {
      c.drawImage(wall, 0, 0, 1600, 1000);
      const m = mist.getContext("2d")!;
      m.imageSmoothingQuality = "high";
      m.drawImage(wall, 0, 0, 64, 40);
    } else {
      c.fillStyle = linux ? "#4d1a3a" : "#22304a";
      c.fillRect(0, 0, 1600, 1000);
    }
    for (const w of wins)
      if (w.open && !w.gone?.at) {
        c.save();
        c.shadowColor = w === front ? "#00000085" : "#00000055";
        c.shadowBlur = w === front ? 60 : 30;
        c.shadowOffsetY = w === front ? 26 : 12;
        box(w.x, w.y, w.w, w.h, w.r, w === term ? "#222" : "#fff");
        c.restore();
        face(w, w === front);
        c.strokeStyle = "#00000052";
        c.lineWidth = 0.8;
        c.beginPath();
        c.roundRect(w.x, w.y, w.w, w.h, w.r);
        c.stroke();
        if (w === term) {
          c.strokeStyle = "#ffffff26";
          c.beginPath();
          c.roundRect(w.x + 0.8, w.y + 0.8, w.w - 1.6, w.h - 1.6, w.r);
          c.stroke();
        }
      }
    if (linux) {
      c.fillStyle = "#131313";
      c.fillRect(0, 0, 1600, BAR);
      box(12, 10, 24, 7, 3.5, "#fff");
      circle(44, 13.5, 2.6, "#8a8a8a");
      text(
        `${month} ${now.getDate()}  ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
        800,
        18.5,
        `500 13px ${UI}`,
        "#f2f2f2",
        "center",
      );
      c.fillStyle = "#1a1a1a";
      c.fillRect(0, BAR, 55, 1000 - BAR);
      if (icons.naturalWidth) {
        c.drawImage(icons, 0, 56, 104, 32, 1600 - 87, 0, 86.7, 26.7);
        for (let i = 0; i < 8; i++) {
          const { x, y } = dockAt(i);
          c.drawImage(icons, i * 56, 0, 56, 56, x, y, 46.7, 46.7);
        }
        c.fillStyle = "#4a4a4a";
        c.fillRect(8, BAR + 8 + 8 * 53, 39, 1);
        c.drawImage(icons, 8 * 56, 0, 56, 56, 4, BAR + 14 + 8 * 53, 46.7, 46.7);
        c.drawImage(icons, 9 * 56, 0, 56, 56, 4, 948, 46.7, 46.7);
      }
      DOCK.forEach((w, i) => {
        if (w?.open) circle(2.8, dockAt(i).y + 23, 2.6, "#e95420");
      });
    } else {
      const LEFT = left(),
        WIDTH = WIDE + room(),
        name = front?.app ?? "Finder",
        mid = BAR / 2,
        base = mid + 5;
      c.save();
      c.shadowColor = "#00000059";
      c.shadowBlur = 5;
      sign("apple", 28, mid - 0.5, 20, "#ffffff");
      let x = 52;
      x += text(name, x, base, `700 14.500px ${UI}`, "#fff") + 21;
      for (const one of MENUS[name]!) x += text(one, x, base, `500 14.500px ${UI}`, "#fff") + 21;
      const hour = now.getHours();
      let right =
        1600 -
        18 -
        text(
          `${day} ${month} ${now.getDate()}  ${hour % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`,
          1582,
          base,
          `500 14.500px ${UI}`,
          "#fff",
          "right",
        ) -
        24;
      for (const [one, size] of [
        ["switches", 21],
        ["search", 19],
        ["wifi", 23],
        ...(kind === "mac" ? [["battery", 29] as const] : []),
      ] as const) {
        sign(one, right, mid, size, "#ffffff");
        right -= 36;
      }
      c.restore();
      c.save();
      c.shadowColor = "#00000040";
      c.shadowBlur = 24;
      c.shadowOffsetY = 6;
      glass(LEFT, 914, WIDTH, 74, 27, "#ffffff3d");
      c.restore();
      if (icons.naturalWidth)
        for (let i = 0; i < 13; i++) {
          const { x, y } = dockAt(i),
            d = 2;
          c.drawImage(icons, i * 144, 0, 144, 144, x - d, y - d, SIZE + 4, SIZE + 4);
          if (i === 7) {
            c.fillStyle = "#fafafa";
            c.fillRect(x + 6, y + 18, 44, 28);
            text(month.toUpperCase(), x + 28, y + 14.5, `700 9px ${UI}`, "#fff", "center");
            text(String(now.getDate()), x + 28, y + 42, `400 27px ${UI}`, "#1d1d1f", "center");
          }
          if (i === 0 || DOCK[i]?.open) circle(x + 28, y + SIZE + 5, 1.9, "#000000b0");
        }
      c.fillStyle = "#ffffff59";
      c.fillRect(dockAt(12).x - room() - 9, 926, 1.2, 50);
      for (const w of docked)
        if (w.gone!.at === 1) {
          const t = slotAt(w);
          c.save();
          c.shadowColor = "#00000059";
          c.shadowBlur = 5;
          c.shadowOffsetY = 1;
          c.imageSmoothingQuality = "high";
          c.drawImage(w.gone!.look, t.x, t.y, t.w, t.h);
          c.restore();
          const i = DOCK.indexOf(w);
          if (icons.naturalWidth) c.drawImage(icons, i * 144, 0, 144, 144, t.x + 32, 921 + 34, 22, 22);
        }
    }
    for (const w of wins) if (w.open && w.gone && w.gone.at > 0 && w.gone.at < 1) bend(w, w.gone);
    if (hasPointer) {
      // As Veynode shows it on a real screen while an agent uses that one.
      const [x, y] = [at.x * 1600, at.y * 1000];
      c.save();
      c.translate(x, y);
      c.shadowColor = "#00000066";
      c.shadowBlur = 8;
      c.beginPath();
      for (const [px, py] of [
        [0, 0],
        [0, 38],
        [10, 29],
        [27, 28],
      ])
        c.lineTo(px!, py!);
      c.closePath();
      c.lineJoin = "round";
      c.lineWidth = 6;
      c.strokeStyle = "#fff";
      c.stroke();
      c.fillStyle = "#328cff";
      c.fill();
      c.restore();
    }
    onChange();
  };
  /** Nothing is drawn before somebody looks at it for the first time. */
  let ready: Promise<void> | undefined;
  const wake = () => {
    if (ready) return ready;
    draw();
    setInterval(later, 30_000);
    return (ready = load().then(draw));
  };
  const later = () => {
    if (!queued && ready) {
      queued = true;
      requestAnimationFrame(draw);
    }
  };
  const type = (s: string) => {
    const w = top();
    if (w === term) {
      const l = lines.at(-1)!;
      if (s === "\n") {
        const said = l.slice(PROMPT.length).trim();
        if (said === "clear") lines.length = 0;
        else if (said)
          lines.push(
            ...({
              ls: ["README.md     package.json  src"],
              pwd: [linux ? "/home/mara/tide-sync" : `/Users/mara/code/${home}`],
              whoami: ["mara"],
              date: [String(new Date()).slice(0, 24)],
            }[said] ?? [
              linux ? `${said.split(" ")[0]}: command not found` : `zsh: command not found: ${said.split(" ")[0]}`,
            ]),
          );
        lines.push(PROMPT);
      } else if (s === "\b") {
        if (l.length > PROMPT.length) lines[lines.length - 1] = l.slice(0, -1);
      } else lines[lines.length - 1] += s;
    } else if (w === notes) note = s === "\b" ? note.slice(0, -1) : note + s;
    later();
  };
  return {
    canvas,
    wake,
    at: () => at,
    isReminded: () => reminded,
    /** The pointer of an agent: that of the person is drawn by the app. */
    showPointer: (isOn: boolean) => {
      hasPointer = isOn;
      later();
    },
    shown: () => wins.filter(({ open, gone }) => open && !gone?.to).map(({ id }) => id),
    system: linux ? ("linux" as const) : ("mac" as const),
    /** Where something is that a finger can press, in parts of the screen. */
    spot: (name: string) => {
      const i = DOCK.indexOf(tide),
        d = dockAt(i),
        [x, y] = name.startsWith("mini-")
          ? (() => {
              const w = wins.find(({ id }) => id === name.slice(5))!;
              return w.gone
                ? [slotAt(w).x + 20, 948]
                : [
                    w.x + (w === term ? (linux ? 602 : 39) : linux ? 774 : 45),
                    w.y + (w === term ? (linux ? 22 : 16) : linux ? 21 : 26),
                  ];
            })()
          : name === "dock"
            ? [d.x + 24, d.y + 24]
            : name === "remind"
              ? [tide.x + 430, tide.y + tide.head + 433 - scroll]
              : [tide.x + 115 + Number(name) * 160, tide.y + tide.head + 42 - scroll];
      return { x: x! / 1600, y: y! / 1000 };
    },
    move: (x: number, y: number) => {
      at = { x, y };
      if (hasPointer) later();
      if (drag) {
        drag.w.x = x * 1600 - drag.dx;
        drag.w.y = Math.max(BAR, y * 1000 - drag.dy);
        later();
      }
    },
    button: (down: boolean, which: number, x: number, y: number) => {
      at = { x, y };
      if (!down) {
        drag = undefined;
        return;
      }
      if (which !== 1) return;
      const px = x * 1600,
        py = y * 1000,
        i = Array.from(DOCK).findIndex((_, i) => {
          const d = dockAt(i),
            s = linux ? 48 : SIZE;
          return px > d.x && px < d.x + s && py > d.y && py < d.y + s;
        });
      const kept = docked.find((w) => {
        const t = slotAt(w);
        return py > 921 && py < 977 && px > t.x - 3 && px < t.x + 56;
      });
      if (kept) {
        send(kept, kept.gone!.to ? 0 : 1);
        return;
      }
      const raise = (w: Win) => {
        w.open = true;
        if (w.gone) send(w, 0);
        wins.splice(wins.indexOf(w), 1);
        wins.push(w);
        later();
      };
      if (i >= 0) {
        const w = DOCK[i];
        if (w) raise(w);
        return;
      }
      const w = wins.findLast((w) => w.open && !w.gone && px > w.x && px < w.x + w.w && py > w.y && py < w.y + w.h);
      if (!w) return;
      if (w.close(px - w.x, py - w.y)) w.open = false;
      else if (w.mini(px - w.x, py - w.y)) {
        raise(w);
        send(w, 1);
      } else {
        raise(w);
        if (py < w.y + w.head) drag = { w, dx: px - w.x, dy: py - w.y };
        else w.press?.(px - w.x, py - w.y - w.head);
      }
      later();
    },
    shift: (down: boolean) => {
      slow = down;
    },
    wheel: (notches: number) => {
      top()?.wheel?.(notches);
      later();
    },
    type,
  };
}
