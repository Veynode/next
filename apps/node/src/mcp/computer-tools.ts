import { beginning } from "@veynode/protocol/printed";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

import { smallPicture } from "../bench/windows";
import { tidyAway } from "../store/held";
import { type Act, type Computer, type ComputerUser, on, placeOf } from "./computer";
import type { Need } from "./consent";
import type { SecretTarget } from "./secret";
import { define, type OwnTool } from "./tool";

/** Of one answer. A browser's window can have a hundred times that. */
const MOST_TEXT = 30_000;
/** The longer side of a picture, in pixels. */
const MOST_PIXELS = 1400;

/** What no tool can see to, so that it stands before what they are for. */
export const COMPUTER_RULES = `In apps click and type with the computer_* tools and not with a script such as osascript: the \
person then sees your pointer. Never repeat a click because it took long. ask_secret and hand_over are for this computer \
only: what needs a password on another one, the person does there by themselves.`;

export const COMPUTER_INSTRUCTIONS = `The computer_* tools see and use the apps of this computer, or of another one \
of the person's where they take a \`computer\`, in the background. Use them when the person asks for something in an \
app, and not for what a command, a file or an API does. computer_look first: it gives each thing in a window a ref, \
which stays good as long as that is there. When you know the next steps, do them in one computer_do, which also says \
what is in the window then: much faster than one by one. After other clicks look again to see what came of them.`;

const ref = z.string().describe("A ref from computer_look or computer_find");
const app = z.string().min(1).describe("The app's name, as in computer_windows");
const where = {
  app: app.optional(),
  window: z.string().optional().describe("The id of a window, from computer_windows"),
};

const mouse = (at: string | undefined): Need => ({
  id: "mouse",
  title: `Use the real mouse${on(at)}`,
  text: "The agent wants to move the mouse itself, which it cannot do in the background. Keep your hands off it meanwhile.",
  once: true,
  bypassed: true,
});
const opening = (name: string, at: string | undefined): Need => ({
  id: `open ${name.toLowerCase()}`,
  title: `Open ${name}${on(at)}`,
  text: `The agent wants to open ${name} on ${at ?? "this computer"}.`,
  once: true,
  bypassed: true,
});

const closing = (name: string, at: string | undefined): Need => ({
  id: `close ${name.toLowerCase()}`,
  title: `Close ${name}${on(at)}`,
  text: `The agent wants to close ${name} on ${at ?? "this computer"}, with all of its windows.`,
  once: true,
  bypassed: true,
});
const pasting = (at: string | undefined): Need => ({
  id: "clipboard",
  title: `Read the clipboard${on(at)}`,
  text: `The agent wants to read what was copied last on ${at ?? "this computer"}. That can be anything, a password too.`,
  once: true,
  bypassed: true,
});

const copying = (at: string | undefined): Need => ({
  id: "copy",
  title: `Write to the clipboard${on(at)}`,
  text: `The agent wants to put a text on the clipboard of ${at ?? "this computer"}, in place of what was copied last.`,
  once: true,
  bypassed: true,
});

/** A window as it was when its picture was taken, and how large that is. */
type Pictured = { picture: Size; bounds: Size };
/** By the id of a window: the last picture the agent has of it. */
export type Pictures = Map<string, Pictured>;
type Size = { width: number; height: number };

/**
 * After a click agent-desktop looks for a menu that may have opened, and searches until its time is up when something in
 * the window does not answer: 5 s by itself, for a click that was done in 0.3 s.
 */
const CLICK_MS = 1500;
const wasNotDone = (error: unknown) =>
  error instanceof Error && error.message.includes('"TIMEOUT"') && error.message.includes('"not_delivered"');

/** Together with the look that follows, less than an agent waits for an answer. */
const STEPS_MS = 40_000;
/** Until a window shows what came of the last step, where the agent does not say what to wait for. */
const SETTLE_MS = 300;
/** Behind another agent's click one waits longer than for its own, and here nobody tries again. */
const STEP_CLICK_MS = 4000;
const opens = z.enum(["window", "menu", "sheet", "popover", "alert"]);
const step = z.object({
  do: z.enum(["click", "right_click", "type", "replace", "press", "select", "scroll", "wait"]),
  ref: ref.optional().describe("For all but press; for wait with `value`"),
  text: z.string().optional().describe("What to type, the option to select, or what wait waits for in the app"),
  keys: z.string().optional().describe("For press, such as return or tab"),
  direction: z.enum(["up", "down", "left", "right"]).optional().describe("For scroll"),
  value: z.string().optional().describe("For wait: until the ref has this value"),
  opens: opens.optional().describe("For wait: until the step before has opened one"),
  closes: opens.optional().describe("For wait: until the step before has closed one"),
  seconds: z.number().min(0.1).max(20).optional().describe("For wait: how long at most"),
});
type Step = z.output<typeof step>;
type In = { app: string; window_id: string | undefined };

/** A step as agent-desktop's `batch` takes it. */
function entryOf(one: Step, window: In): { command: string; args: Record<string, unknown> } {
  const { do: what, ref, text, keys, direction } = one;
  const need = <Value>(value: Value | undefined, name: string): Value => {
    if (value === undefined) throw new Error(`${what} needs \`${name}\``);
    return value;
  };
  if (what === "press") return { command: "press", args: { app: window.app, combo: need(keys, "keys") } };
  if (what === "wait") return { command: "wait", args: waitOf(one, window) };
  const ref_id = need(ref, "ref");
  if (what === "type") return { command: "type", args: { ref_id, text: need(text, "text") } };
  if (what === "replace") return { command: "set-value", args: { ref_id, value: need(text, "text") } };
  if (what === "scroll") return { command: "scroll", args: { ref_id, direction: direction ?? "down", amount: 3 } };
  const quick = { ref_id, timeout_ms: STEP_CLICK_MS };
  if (what === "select") return { command: "select", args: { ...quick, value: need(text, "text") } };
  return { command: what === "click" ? "click" : "right-click", args: quick };
}

/** An event counts from before the step it follows: agent-desktop looks ahead for it in a `batch`. */
function waitOf({ ref, text, value, opens, closes, seconds = 5 }: Step, { app, window_id }: In) {
  const ms = Math.round(seconds * 1000);
  const all = [
    ...(text === undefined ? [] : [{ app, window_id, text }]),
    ...(value === undefined ? [] : [{ element: ref, predicate: "value", value }]),
    ...(opens === undefined ? [] : [opens === "window" ? { app, event: "window-opened" } : { app, surface: opens }]),
    ...(closes === undefined ? [] : [{ app, event: closes === "window" ? "window-closed" : "surface-dismissed" }]),
  ];
  if (all.length > 1) throw new Error("wait waits for one thing: `text`, `value`, `opens` or `closes`");
  if (value !== undefined && ref === undefined) throw new Error("wait needs the `ref` that is to have the `value`");
  return all[0] ? { ...all[0], timeout: ms } : { ms };
}

/** The tools by which an agent sees and uses the apps of this computer: those of agent-desktop's it needs, in short. */
export function computerTools(computer: Computer, user: ComputerUser, pictured: Pictures = new Map()): OwnTool[] {
  const at = placeOf(user);
  const look = (command: string, args: Record<string, unknown>, more: Pick<Act, "ms" | "sees" | "titled"> = {}) =>
    computer.run(user, { command, args, ...more });
  const act = async (command: string, args: Record<string, unknown>, more: { real?: true; needs?: Need } = {}) =>
    outcomeOf(await computer.run(user, { command, args, acts: true, ...more }));
  /** An app that was too busy for that gets the whole time, once it is sure that nothing was clicked. */
  const click = (command: string, args: Record<string, unknown>) =>
    act(command, { ...args, timeout_ms: CLICK_MS }).catch((error: unknown) => {
      if (wasNotDone(error)) return act(command, args);
      throw error;
    });
  /** With `skeleton` only what is around the rest, and that by itself for a window that is too much to read at once. */
  const see = async (args: Record<string, unknown>, more: Pick<Act, "sees"> = {}, skeleton = false) => {
    const outline = async () => treeOf(await look("snapshot", { ...args, compact: true, skeleton: true }, more));
    if (skeleton) return await outline();
    const all = linesOf(await look("snapshot", { max_depth: 20, ...args, compact: true }, more));
    return all.length <= MOST_TEXT ? all : `${await outline()}\n${TOO_MUCH}`;
  };
  const windows = async (args: Record<string, unknown>, more: Pick<Act, "titled"> = {}) =>
    (await look("list_windows", args, more)) as Window[];
  const clickAt = async (window: string, at: Place) => {
    const seen = pictured.get(window);
    if (!seen) throw new Error("`at` is a place in the picture of a window: take one with computer_screenshot first");
    const now = (await windows({})).find(({ id }) => id === window)?.bounds;
    if (now?.width !== seen.bounds.width || now.height !== seen.bounds.height)
      throw new Error("The window is not as it was in its picture. Take another one");
    return act("mouse_click", { window_id: window, window_xy: placeIn(seen, at) });
  };
  return [
    define({
      name: "computer_windows",
      title: "List windows",
      description: "The windows of the apps that are open.",
      reads: true,
      input: z.object({ app: app.optional() }),
      run: async (args) => windowsOf(await windows(args, { titled: true })),
    }),
    define({
      name: "computer_look",
      title: "Look at a window",
      description:
        "What is in a window, as lines: ref, role, name, value and state of each thing. Say which app or window.",
      reads: true,
      input: z.object({
        ...where,
        inside: ref.optional().describe("Only what is in this ref: for a part that was left out"),
        part: z
          .enum(["window", "menubar", "menu", "sheet", "popover", "alert"])
          .default("window")
          .describe("Another surface of the app, such as a menu that is open"),
        depth: z.number().int().min(1).max(50).default(20),
        outline: z
          .boolean()
          .default(false)
          .describe("Only the large parts, each with a ref for `inside`: quick, for a window with very much in it"),
      }),
      run: async ({ app, window, inside, part, depth, outline }) =>
        await see(
          {
            ...(inside === undefined ? { app, window_id: window, surface: part } : { root: inside }),
            ...(!outline && { max_depth: depth }),
          },
          inside === undefined && part === "window" ? { sees: { app, window_id: window } } : {},
          outline,
        ),
    }),
    define({
      name: "computer_find",
      title: "Find in a window",
      description: "Finds things in a window by their text or role, with their refs. Shorter than all of a window.",
      reads: true,
      input: z.object({
        ...where,
        text: z.string().optional().describe("In its name, value or description"),
        role: z.string().optional().describe("Such as button, textfield, checkbox, link"),
      }),
      run: async ({ app, window, text, role }) =>
        short(
          JSON.stringify(
            await look("find", { app, window_id: window, text, role, limit: 30 }, { sees: { app, window_id: window } }),
          ),
        ),
    }),
    define({
      name: "computer_screenshot",
      title: "Take a picture of a window",
      description:
        "A picture of a window, for what computer_look does not say, such as how it looks or what is drawn in it. It " +
        "costs much more. A place in it is for computer_click.",
      reads: true,
      input: z.object(where),
      run: async ({ app, window }) => {
        const folder = mkdtempSync(join(tmpdir(), "veynode-screen-"));
        try {
          const path = join(folder, "window.png");
          const open = await windows({ app });
          // Of several the agent has to say which. The one in front would be a guess.
          const one =
            window === undefined ? (open.length === 1 ? open[0] : undefined) : open.find(({ id }) => id === window);
          const sees = one ? { window_id: one.id } : { app, window_id: window };
          await look("screenshot", { ...sees, output_path: path }, { sees });
          const size = sizeOf(path);
          const image = { type: "image" as const, ...(await smallPicture(path, MOST_PIXELS)) };
          if (!one?.bounds) return [image];
          pictured.set(one.id, { picture: size, bounds: one.bounds });
          return [
            image,
            { type: "text", text: `The window ${one.id}, ${size.width} x ${size.height} px in this picture` },
          ];
        } finally {
          tidyAway(folder);
        }
      },
    }),
    define({
      name: "computer_wait",
      title: "Wait",
      description:
        "Waits for a text to show in an app, for a thing that can be used or has a value, for a window, a menu or the " +
        "like, or only for some time. After a click computer_do waits better: it misses nothing in between.",
      reads: true,
      input: z.object({
        app: app.optional(),
        window: where.window.describe("With `text` or `opens`, where the app has several windows"),
        text: z.string().optional().describe("Until this shows in the app"),
        ref: ref.optional().describe("Until this can be clicked, or has the `value`"),
        value: z.string().optional(),
        title: z.string().optional().describe("Until a window with this in its title is open"),
        opens: z.enum(["menu", "sheet", "popover", "alert"]).optional().describe("Until the app has one open"),
        seconds: z.number().min(0.1).max(40).default(10).describe("How long at most"),
      }),
      run: async ({ app, window: window_id, text, ref, value, title, opens, seconds }) => {
        if (value !== undefined && ref === undefined) throw new Error("Say which `ref` is to have the `value`");
        const ms = Math.round(seconds * 1000);
        const all = [
          ...(text === undefined ? [] : [{ app, window_id, text }]),
          ...(ref === undefined
            ? []
            : [
                {
                  element: ref,
                  ...(value === undefined ? { predicate: "actionable" } : { predicate: "value", value }),
                },
              ]),
          ...(title === undefined ? [] : [{ app, window: title }]),
          ...(opens === undefined ? [] : [{ app, window_id, surface: opens }]),
        ];
        if (all.length > 1) throw new Error("Wait for one thing at a time: `text`, `ref`, `title` or `opens`");
        await look("wait", all[0] ? { ...all[0], timeout: ms } : { ms }, { ms: ms + 10_000 });
        return all[0] ? "It is there" : "Waited";
      },
    }),
    define({
      name: "computer_click",
      title: "Click",
      description:
        "Clicks something, in the background: a ref, or where computer_look has none for it, such as in a drawing, a place.",
      reads: false,
      input: z.object({
        ref: ref.optional(),
        window: where.window,
        at: z
          .object({ x: z.number().min(0), y: z.number().min(0) })
          .optional()
          .describe("Without a ref: a place in the last picture of that window, in its px"),
        button: z.enum(["left", "right"]).default("left").describe("right only with a ref"),
      }),
      run: ({ ref, window, at, button }) => {
        if (ref !== undefined && at === undefined)
          return click(button === "right" ? "right_click" : "click", { ref_id: ref });
        if (ref !== undefined || at === undefined || window === undefined)
          throw new Error("Say `ref`, or `window` and `at`");
        if (button === "right") throw new Error("A right click needs a `ref`: it does not work at a place");
        return clickAt(window, at);
      },
    }),
    define({
      name: "computer_do",
      title: "Do several steps",
      description:
        "Does steps you already know in one window, one after the other, such as filling in a form and saving it. It " +
        "stops at the first that fails, and says what is in the window then, or in the one it opened, with new refs. Let a wait follow what " +
        "takes time. Not for what the person has to allow first, such as sending or buying: do that by itself.",
      reads: false,
      input: z.object({ app, window: where.window, steps: z.array(step).min(1).max(20) }),
      run: async ({ app, window: window_id, steps }) => {
        const entries = steps.map((one) => entryOf(one, { app, window_id }));
        if (steps.at(-1)?.do !== "wait") entries.push({ command: "wait", args: { ms: SETTLE_MS } });
        const said = await computer.run(user, {
          command: "batch",
          args: { commands_json: JSON.stringify(entries), stop_on_error: true, timeout_ms: STEPS_MS },
          ...{ acts: true, many: true, ms: STEPS_MS + 5000 },
        });
        const { text, isDone, opened } = stepsOf(said, steps);
        const seen = await see(opened === undefined ? { app, window_id } : { window_id: opened }).catch(
          (error: Error) => `The window cannot be read now: ${error.message}`,
        );
        const all = `${text}\n\n${seen}`;
        if (!isDone) throw new Error(all);
        return all;
      },
    }),
    define({
      name: "computer_type",
      title: "Type",
      description: "Puts text into a field, where its cursor is.",
      reads: false,
      input: z.object({
        ref,
        text: z.string(),
        replace: z.boolean().default(false).describe("In place of what is there"),
      }),
      run: ({ ref, text, replace }) =>
        replace ? act("set_value", { ref_id: ref, value: text }) : act("type", { ref_id: ref, text }),
    }),
    define({
      name: "computer_press",
      title: "Press keys",
      description:
        "Presses a key or a combination in an app: return, escape, tab, down, shift+tab, cmd+s. One with cmd, ctrl or alt " +
        "only reaches the app in front. In another one click the menu's item instead: computer_look with `part` menubar.",
      reads: false,
      input: z.object({ app, keys: z.string().min(1) }),
      run: ({ app, keys }) => act("press", { app, combo: keys }),
    }),
    define({
      name: "computer_select",
      title: "Choose an option",
      description: "Chooses an option of a list or a drop-down, by its name.",
      reads: false,
      input: z.object({ ref, option: z.string() }),
      run: ({ ref, option }) => click("select", { ref_id: ref, value: option }),
    }),
    define({
      name: "computer_scroll",
      title: "Scroll",
      description: "Scrolls a part of a window.",
      reads: false,
      input: z.object({
        ref,
        direction: z.enum(["up", "down", "left", "right"]).default("down"),
        amount: z.number().int().min(1).max(50).default(3),
      }),
      run: ({ ref, direction, amount }) => act("scroll", { ref_id: ref, direction, amount }),
    }),
    define({
      name: "computer_open_app",
      title: "Open an app",
      description: "Opens an app. The person is asked first.",
      reads: false,
      input: z.object({ app }),
      run: ({ app }) => act("launch", { app }, { needs: opening(app, at) }),
    }),
    define({
      name: "computer_close_app",
      title: "Close an app",
      description:
        "Closes an app as its menu does: one with something unsaved asks, and stays open. The person is asked first.",
      reads: false,
      destroys: true,
      input: z.object({ app }),
      run: ({ app }) => act("close_app", { app }, { needs: closing(app, at) }),
    }),
    define({
      name: "computer_window",
      title: "Arrange a window",
      description: "Makes a window another size, moves it, or minimizes, maximizes or restores it.",
      reads: false,
      input: z.object({
        window: z.string().describe("The id of a window, from computer_windows"),
        action: z.enum(["resize", "move", "minimize", "maximize", "restore"]),
        width: z.number().min(1).optional().describe("For resize, with height"),
        height: z.number().min(1).optional(),
        x: z.number().optional().describe("For move, with y: where its upper left corner is to be on the screen"),
        y: z.number().optional(),
      }),
      run: ({ window: window_id, action, width, height, x, y }) => {
        if (action === "resize") {
          if (width === undefined || height === undefined) throw new Error("resize needs `width` and `height`");
          return act("resize_window", { window_id, width, height });
        }
        if (action === "move") {
          if (x === undefined || y === undefined) throw new Error("move needs `x` and `y`");
          return act("move_window", { window_id, x, y });
        }
        return act(action, { window_id });
      },
    }),
    define({
      name: "computer_clipboard",
      title: "Use the clipboard",
      description:
        "Reads the text on the clipboard. With `text` it puts that there, in place " +
        "of what the person has copied: only when they want it there, for computer_type needs no clipboard. They are " +
        "asked first for both.",
      reads: false,
      input: z.object({ text: z.string().min(1).max(MOST_TEXT).optional() }),
      run: async ({ text }) => {
        if (text !== undefined) return act("clipboard_set", { text }, { real: true, needs: copying(at) });
        return copiedOf(await computer.run(user, { command: "clipboard_get", args: {}, needs: pasting(at) }));
      },
    }),
    define({
      name: "computer_mouse",
      title: "Use the real mouse",
      description:
        "Moves the person's own mouse, for what does not work in the background: a double click, a drag, resting on " +
        "something, or a click that computer_click could not do. The person is asked first.",
      reads: false,
      input: z.object({
        action: z.enum(["click", "double_click", "hover", "drag"]),
        ref,
        to: ref.optional().describe("Where a drag ends"),
      }),
      run: ({ action, ref, to }) => {
        if (action === "drag" && to === undefined) throw new Error("A drag needs `to`");
        return act(action, action === "drag" ? { from: ref, to } : { ref_id: ref }, {
          real: true,
          needs: mouse(at),
        });
      },
    }),
  ];
}

/** The field a secret goes into, which has to hide it. What it is called is what its app says, not the agent. */
export async function secretField(computer: Computer, user: ComputerUser, ref: string): Promise<SecretTarget> {
  const find = async () => {
    const said = await computer.run(user, { command: "snapshot", args: { root: ref, compact: true } });
    const { app = "", window, tree } = said as { app?: string; window?: { title?: string }; tree?: Node };
    if (!tree?.states?.includes("secure"))
      throw new Error("This is not a field that hides what is in it. If the secret belongs there, use hand_over");
    return { kind: "field" as const, app, window: window?.title ?? "", field: tree.name || tree.description || "" };
  };
  const place = await find();
  return {
    place,
    put: async (secret) => {
      if (!Bun.deepEquals(await find(), place)) throw new Error("The field is not the one it was");
      // Without `acts`: it is the person who does this, whatever else waits for their answer.
      await computer.run(user, { command: "set_value", args: { ref_id: ref, value: secret } });
      return `It is in the field${place.field && ` ${place.field}`} of ${place.app}`;
    },
  };
}

type Node = {
  ref_id?: string;
  role?: string;
  name?: string;
  description?: string;
  value?: unknown;
  states?: string[];
  children_count?: number;
  children?: Node[];
};

/**
 * What agent-desktop says of a window as JSON, in a line for each thing: a quarter of the length. `refs`: for who
 * is to use it with these tools.
 */
export const treeOf = (said: unknown, refs = true): string => short(linesOf(said, refs));

const TOO_MUCH =
  "(There is more in it than can be read at once, so these are only its large parts. Use computer_find, or " +
  "computer_look with one of them as `inside`)";

function linesOf(said: unknown, refs = true): string {
  const { app, tree, complete } = said as { app?: string; tree?: Node; complete?: boolean };
  const lines: string[] = [];
  const add = (node: Node, depth: number) => {
    const { ref_id, role = "", name, description, value, states = [], children_count, children = [] } = node;
    const words = [
      refs && ref_id,
      role,
      name && JSON.stringify(name),
      description && description !== name && `(${description})`,
      value !== undefined && value !== null && value !== "" && value !== name && `= ${JSON.stringify(value)}`,
      states.length > 0 && `[${states.join(", ")}]`,
      children_count !== undefined && children.length === 0 && children_count > 0 && `… ${children_count} inside`,
    ].filter(Boolean);
    // One that says nothing of itself is only around others.
    const isBare = !ref_id && !name && !description && (value === undefined || value === null || value === "");
    if (!isBare || (children_count !== undefined && children.length === 0))
      lines.push("  ".repeat(depth) + words.join(" "));
    for (const child of children) add(child, isBare ? depth : depth + 1);
  };
  if (tree) add(tree, 0);
  if (complete === false) lines.push("(Not all of it could be read)");
  return [...(app ? [app] : []), ...lines].join("\n");
}

type Window = {
  id: string;
  app_name: string;
  title?: string;
  is_focused?: boolean;
  minimized?: boolean;
  bounds?: Size;
};
type Place = { x: number; y: number };

/** How large a picture is once it was made smaller. A PNG has its size at the same place always. */
function sizeOf(path: string): Size {
  const png = readFileSync(path);
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const by = Math.min(1, MOST_PIXELS / Math.max(width, height));
  return { width: Math.round(width * by), height: Math.round(height * by) };
}

/** Where in a window a place of its picture is, as agent-desktop takes it. */
function placeIn({ picture, bounds }: Pictured, { x, y }: Place): string {
  if (x >= picture.width || y >= picture.height)
    throw new Error(`The picture is only ${picture.width} x ${picture.height} px`);
  const [across, down] = [bounds.width / picture.width, bounds.height / picture.height];
  // With something around the window in it, such as a shadow, the click would go beside what the agent sees.
  if (Math.abs(across / down - 1) > 0.03) throw new Error("The picture does not fit the window. Click a ref instead");
  return `${Math.floor(x * across)},${Math.floor(y * down)}`;
}

function copiedOf(said: unknown): string {
  const { text, found } = (said ?? {}) as { text?: unknown; found?: boolean };
  if (text === "" || found === false) return "There is no text on the clipboard";
  if (typeof text !== "string") throw new Error("What is on the clipboard could not be read as text");
  return text.length <= MOST_TEXT ? text : `${beginning(text, MOST_TEXT)}\n(Cut off here)`;
}

function windowsOf(windows: Window[]): string {
  if (windows.length === 0) return "No windows";
  return short(
    windows
      .map(({ id, app_name, title, is_focused, minimized }) =>
        [id, app_name, JSON.stringify(title ?? ""), is_focused && "[in front]", minimized && "[minimized]"]
          .filter(Boolean)
          .join(" "),
      )
      .join("\n"),
  );
}

/** What came of each step: agent-desktop says that all went well when one of them did not. */
function stepsOf(said: unknown, steps: Step[]): { text: string; isDone: boolean; opened: string | undefined } {
  const { results = [] } = (said ?? {}) as { results?: { ok: boolean; data?: unknown; error?: unknown }[] };
  const lines = steps.map(({ do: what }, i) => {
    const one = results[i];
    const came = !one
      ? "Not done"
      : one.ok
        ? what === "wait"
          ? "Done"
          : outcomeOf(one.data)
        : JSON.stringify(one.error);
    return `${i + 1}. ${what}: ${came}`;
  });
  const events = results.map(({ data }) => (data as { event?: { kind?: string; window_id?: string } } | null)?.event);
  const opened = events.findLast((event) => event?.kind === "window_opened")?.window_id;
  return { text: lines.join("\n"), isDone: steps.every((_, i) => results[i]?.ok), opened };
}

/** Whether it was done, as far as agent-desktop could see. */
function outcomeOf(said: unknown): string {
  const { disposition } = (said ?? {}) as { disposition?: { delivery?: string } };
  return disposition?.delivery === "delivered_verified" ? "Done" : `Sent (${disposition?.delivery ?? "not verified"})`;
}

const short = (text: string): string =>
  text.length <= MOST_TEXT
    ? text
    : `${beginning(text, MOST_TEXT)}\n(Cut off here. Use computer_find, or computer_look with \`inside\`)`;
