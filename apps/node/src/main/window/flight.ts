import type { ScreenBox } from "@veynode/protocol";
import { BrowserWindow, screen, systemPreferences } from "electron";

/**
 * What the person sees when both Command or Ctrl keys send a window to a chat: it flashes, and its picture flies from where the
 * window is into the composer. That goes over every app, so it is drawn on a clear window over the whole display, which
 * takes no press and no key. A window is on one display only: where the way leads to another, each has one, and both
 * draw the same at the same time.
 */
const FLASH_MS = 360;
const FLY_MS = 380;
/** Both have heard of it by then. */
const AHEAD_MS = 40;
/** Nobody has said by then where it goes. */
const LOST_MS = 5000;
/** Of a window, and of the picture in the composer (`card-picture` in packages/chat). */
const CORNER = { window: process.platform === "darwin" ? 16 : 8, card: 6 };

const PAGE = `<!doctype html><meta charset="utf-8"><style>
html, body { margin: 0; overflow: hidden; background: transparent }
div, img { position: fixed; box-sizing: border-box }
div { background: #fff; opacity: 0 }
img { object-fit: cover; object-position: center top; box-shadow: 0 24px 60px rgb(0 0 0 / .35), 0 0 0 .5px rgb(0 0 0 / .2) }
</style><script>
const at = (box, corner) => ({ left: box.x + "px", top: box.y + "px", width: box.width + "px", height: box.height + "px", borderRadius: corner + "px" });
let img;
function flash(box, corner, ms) {
  const light = document.body.appendChild(document.createElement("div"));
  Object.assign(light.style, at(box, corner));
  light.animate({ opacity: [0, .7, 0], offset: [0, .2, 1], easing: "ease-out" }, ms).finished.then(() => light.remove());
}
async function show(src, box, corner) {
  img = new Image();
  img.src = src;
  Object.assign(img.style, at(box, corner));
  await img.decode();
  document.body.append(img);
}
async function fly(from, to, corners, start, ms) {
  const [a, b] = [at(from, corners[0]), at(to, corners[1])];
  const go = (names, easing) =>
    img.animate(Object.fromEntries(names.map((name) => [name, [a[name], b[name]]])), { duration: ms, delay: start - Date.now(), easing, fill: "both" });
  // Apart, so that it goes in a curve: first it gets small, and then it falls into its place.
  go(["width", "height", "borderRadius"], "cubic-bezier(.3, .7, .1, 1)");
  go(["left"], "cubic-bezier(.45, 0, .2, 1)");
  await go(["top"], "cubic-bezier(.5, -.12, .3, 1)").finished;
}
async function fade() {
  await img?.animate({ opacity: [1, 0] }, { duration: 200, fill: "both" }).finished;
}
</script>`;

/** Elsewhere than on a Mac a window is told in the pixels of the screen, and Electron counts in points. */
function inPoints(box: ScreenBox): ScreenBox {
  if (process.platform === "darwin") return box;
  const [from, to] = [
    screen.screenToDipPoint({ x: box.x, y: box.y }),
    screen.screenToDipPoint({ x: box.x + box.width, y: box.y + box.height }),
  ];
  return { ...from, width: to.x - from.x, height: to.y - from.y };
}

type Pane = { window: BrowserWindow; ready: Promise<void> };

/** The display that a box is on, with a window over it. */
function paneOver(box: ScreenBox): Pane {
  const { bounds } = screen.getDisplayMatching(rounded(box));
  // What covers a display to its last line is a film or a game to Windows, which takes the taskbar away for it.
  if (process.platform === "win32") bounds.height--;
  const window = new BrowserWindow({
    ...bounds,
    ...{ show: false, frame: false, transparent: true, hasShadow: false, roundedCorners: false },
    ...{ focusable: false, resizable: false, movable: false, skipTaskbar: true, enableLargerThanScreen: true },
    webPreferences: { backgroundThrottling: false },
  });
  window.setIgnoreMouseEvents(true);
  window.setAlwaysOnTop(true, "screen-saver");
  // Otherwise it would hide the app from the Dock for that.
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  const ready = window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`).then(() => {
    if (window.isDestroyed()) return;
    window.setBounds(bounds);
    window.showInactive();
  });
  return { window, ready };
}

const rounded = ({ x, y, width, height }: ScreenBox) => ({
  ...{ x: Math.round(x), y: Math.round(y) },
  ...{ width: Math.round(width), height: Math.round(height) },
});

const displayOf = (box: ScreenBox) => screen.getDisplayMatching(rounded(box)).id;

/** Has a pane do something at a place of the screen. */
async function run({ window, ready }: Pane, name: string, args: unknown[], ...boxes: ScreenBox[]): Promise<void> {
  await ready;
  if (window.isDestroyed()) return;
  const { x, y } = window.getBounds();
  const here = boxes.map((box) => ({ ...box, x: box.x - x, y: box.y - y }));
  const all = [...(name === "show" ? [args[0], ...here, ...args.slice(1)] : [...here, ...args])];
  await window.webContents.executeJavaScript(`${name}(${all.map((one) => JSON.stringify(one)).join()})`);
}

export class Flight {
  readonly #from: ScreenBox;
  readonly #first: Pane;
  readonly #lost: NodeJS.Timeout;
  #picture: string | undefined;
  #shown: Promise<void> = Promise.resolve();

  private constructor(
    readonly shot: string,
    from: ScreenBox,
  ) {
    this.#from = from;
    this.#first = paneOver(from);
    this.#lost = setTimeout(() => this.end(), LOST_MS);
    void run(this.#first, "flash", [CORNER.window, FLASH_MS], from).catch(() => {});
  }

  /** Undefined where the person wants things to stand still. */
  static begin(shot: string, from: ScreenBox): Flight | undefined {
    const { shouldRenderRichAnimation: moves, prefersReducedMotion: still } = systemPreferences.getAnimationSettings();
    return moves && !still ? new Flight(shot, inPoints(from)) : undefined;
  }

  /** The picture is there: it takes the place of the window, before Veynode comes over that. */
  async show(picture: string): Promise<void> {
    this.#picture = picture;
    this.#shown = run(this.#first, "show", [picture, CORNER.window], this.#from).catch(() => {});
    await this.#shown;
  }

  /** It has a place now. Done when it is there. */
  async land(to: ScreenBox): Promise<void> {
    await this.#shown;
    const panes = [this.#first];
    try {
      if (this.#picture === undefined) return;
      if (displayOf(to) !== displayOf(this.#from)) {
        const second = paneOver(to);
        panes.push(second);
        await run(second, "show", [this.#picture, CORNER.window], this.#from);
      }
      const how = [[CORNER.window, CORNER.card], Date.now() + AHEAD_MS, FLY_MS];
      await Promise.all(panes.map((pane) => run(pane, "fly", how, this.#from, to)));
    } catch {
      // It was ended meanwhile, or the display went.
    } finally {
      // The page draws its own first, or there would be a gap.
      setTimeout(() => panes.forEach(({ window }) => window.destroy()), 50);
      clearTimeout(this.#lost);
    }
  }

  end(): void {
    clearTimeout(this.#lost);
    void run(this.#first, "fade", [])
      .catch(() => {})
      .finally(() => this.#first.window.isDestroyed() || this.#first.window.destroy());
  }
}
