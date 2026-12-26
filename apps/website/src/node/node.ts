/**
 * A node that is in the page. The web app in each frame of the website connects to it as to a computer's, so what is
 * done in one frame is so in the others too. What it answers was recorded (recorded.ts); what the agent says is written here.
 */
import {
  OLDEST_PROTOCOL,
  PROTOCOL_VERSION,
  packFrame,
  packOutput,
  parseRequest,
  readFrame,
  readSelection,
  withMentions,
} from "@veynode/protocol";
import { folded, wordsIn } from "@veynode/protocol/search";

import { type Desk, makeDesk } from "./desk";
import { LIGHTHOUSE, SEA, SHANTY } from "./inputs";
import { recorded as data } from "./recorded";
import { makeSound } from "./sound";

type Any = any;
type Conn = {
  tell: (m: Any) => void;
  bytes: (channel: number, payload: Uint8Array) => void;
  open: Set<string>;
  screens: Map<number, () => void>;
  sounds: Map<number, ReturnType<typeof makeSound>>;
  terminals: Map<number, string>;
  phone: boolean;
};
const HERE = "/demo/";
const APPS: Record<string, Any> = {
  ios: {
    server: "iOS simulator",
    tool: "simulator",
    title: "iPhone 17e",
    input: {},
    result: { content: [{ type: "text", text: "Shown" }] },
  },
  android: {
    server: "Android simulator",
    tool: "simulator",
    title: "Pixel 9",
    input: {},
    result: { content: [{ type: "text", text: "Shown" }] },
  },
  scene: {
    server: "Three.js",
    tool: "show_threejs_scene",
    title: "Lighthouse",
    input: { code: LIGHTHOUSE, height: 620 },
  },
  music: { server: "Sheet Music", tool: "play-sheet-music", title: "Drunken Sailor", input: { abcNotation: SHANTY } },
  shader: { server: "ShaderToy", tool: "render-shadertoy", title: "Evening sea", input: { fragmentShader: SEA } },
  plan: { server: "Scenario Modeler", tool: "get-scenario-data", title: "Next year's revenue", input: {} },
};
const ORDER = ["scene", "music", "shader", "plan", "ios", "android"];
const appTab = (id: string) => ({
  id: `app-${id}`,
  kind: "app",
  appId: id,
  title: APPS[id].title,
  server: APPS[id].server,
});
const now = Date.now(),
  MIN = 60_000;
const files: Record<string, string> = { ...(data as Any).files };
let committed: { message: string } | undefined;
const pages = new Map<string, Promise<string>>();
const pageOf = (name: string) => {
  let one = pages.get(name);
  if (!one) pages.set(name, (one = fetch(`${HERE}pages/${name}`).then((r) => r.text())));
  return one;
};
/** The wheel over an App moves the page, as over the rest of the frame. */
const WHEEL = `<script>addEventListener("wheel",e=>{if(!e.ctrlKey&&!document.hasFocus()){e.preventDefault();e.stopImmediatePropagation();parent.postMessage({demoWheel:e.deltaY},"*")}},{passive:false,capture:true})</script>`;

const EMPTY = {
  config: [],
  commands: [],
  usage: null,
  queue: [],
  later: [],
  goesOnAt: null,
  starting: false,
  tasks: [],
  endedTasks: [],
  notes: [],
  retrying: null,
  bench: { tabs: [], canReopen: false },
};

class Computer {
  conns = new Set<Conn>();
  sessions = new Map<string, Any>();
  logs = new Map<string, { state: Any; events: Any[] }>();
  hello: Any;
  closed: Any[] = [];
  count = 0;
  constructor(
    readonly key: string,
    recorded: Any,
    readonly desk: Desk | undefined,
  ) {
    this.hello = {
      ...recorded.hello,
      protocol: PROTOCOL_VERSION,
      oldest: OLDEST_PROTOCOL,
      system: desk?.system ?? "mac",
      hasScreen: true,
      scheduled: [],
      config: { ...recorded.hello.config, git: true, preventSleep: "waiting" },
    };
    const last = Math.max(...recorded.hello.sessions.map((s: Any) => s.updatedAt)),
      by = now - 2 * MIN - last;
    const moved = (value: Any): Any =>
      typeof value === "number" && value > 1.6e12
        ? value + by
        : Array.isArray(value)
          ? value.map(moved)
          : value && typeof value === "object"
            ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, moved(v)]))
            : value;
    for (const s of recorded.hello.sessions) {
      this.sessions.set(s.id, moved(s));
      this.logs.set(s.id, moved(structuredClone(recorded.sessions[s.id])));
    }
    const { session } = recorded.hello.global;
    this.logs.set(session.id, { state: { ...EMPTY, bench: { tabs: [], canReopen: false } }, events: [] });
    this.agents = recorded.agents;
  }
  agents: Any[];
  get globalId() {
    return this.hello.global.session.id;
  }
  tell(m: Any) {
    for (const c of this.conns) c.tell(m);
  }
  line(id: string, change: Any) {
    const s = { ...this.sessions.get(id), ...change, updatedAt: Date.now() };
    for (const k in s) if (s[k] === undefined) delete s[k];
    this.sessions.set(id, s);
    this.tell({ event: "session", session: s });
  }
  state(id: string, change: Any) {
    const log = this.logs.get(id)!;
    log.state = { ...log.state, ...change };
    for (const c of this.conns) if (c.open.has(id)) c.tell({ event: "state", sessionId: id, state: change });
    if (id === this.globalId && change.bench) {
      this.hello.global = { ...this.hello.global, bench: change.bench };
      this.tell({ event: "global", bench: change.bench });
    }
  }
  log(id: string, ...entries: Any[]) {
    const { events } = this.logs.get(id)!;
    const made = entries
      .map((e) => ({ seq: (events.at(-1)?.seq ?? 0) + 1, at: Date.now(), ...e }))
      .map((e, i) => ({ ...e, seq: e.seq + i }));
    events.push(...made);
    for (const c of this.conns) if (c.open.has(id)) c.tell({ event: "log", sessionId: id, entries: made });
  }
}
const recorded = (data as Any).computers;
/** What is in the clipboard of each, by its key. */
const copied = new Map<string, string>();
const SCREENS = ["linux", "mini", "mac"];
const desks: Record<string, Desk> = {};
const painted = (key: string) => () => {
  for (const c of computers[key]?.conns ?? []) for (const paint of c.screens.values()) paint();
};
const computers: Record<string, Computer> = {};
for (const key of ["linux", "mini", "mac"] as const) {
  desks[key] = makeDesk(key, painted(key));
  computers[key] = new Computer(key, recorded[key], desks[key]);
}
const mac = computers.mac!;
{
  // The chat in front: what the agent did, and the two phones it tried it on.
  const tide = mac.logs.get("tide")!,
    t = tide.events[0].at;
  const text = (s: string) => ({
      type: "update",
      update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: s } },
    }),
    tool = (id: string, title: string, kind: string, more: Any = {}) => ({
      type: "update",
      update: { sessionUpdate: "tool_call", toolCallId: id, title, kind, status: "completed", ...more },
    });
  const app = (id: string) => [
    {
      type: "app",
      app: { id, server: APPS[id].server, tool: APPS[id].tool, title: APPS[id].title, input: APPS[id].input, view: id },
    },
    { type: "app_result", appId: id, result: APPS[id].result ?? (data as Any).apps[id].result },
  ];
  const git = (data as Any).git.before["text uncommitted src/Today.tsx"].structuredContent;
  tide.events = [
    { type: "prompt", content: tide.events[0].content },
    text("I'll look at how the page picks its times first."),
    tool("a", "Read Today.tsx", "read"),
    tool("b", "Read tides.ts", "read"),
    tool("c", "Edit Today.tsx", "edit", {
      content: [
        { type: "diff", path: "/Users/mara/code/tidebook/src/Today.tsx", oldText: git.oldText, newText: git.newText },
      ],
    }),
    tool("d", "Write next.ts", "edit", {
      content: [
        { type: "diff", path: "/Users/mara/code/tidebook/src/next.ts", oldText: null, newText: files["src/next.ts"] },
      ],
    }),
    tool("e", "bun test", "execute", {
      rawInput: { command: "bun test" },
      content: [{ type: "content", content: { type: "text", text: "42 pass\n0 fail" } }],
    }),
    ...app("ios"),
    ...app("android"),
    text(
      "The page now opens with the next high water and how long the tide still rises. All 42 tests pass.\n\nI also tried it on an iPhone and a Pixel. Both are open beside this chat.",
    ),
    { type: "turn_end", stopReason: "end_turn" },
  ].map((e, i) => ({ seq: i + 1, at: t + i * 900, ...e }));
  tide.state = {
    ...EMPTY,
    commands: [],
    bench: {
      canReopen: false,
      tabs: [
        { id: "web-1", kind: "web", url: "http://localhost:4173/", title: "Tidebook" },
        { id: "git", kind: "own", app: "git" },
        appTab("ios"),
        appTab("android"),
        { id: "terminal-1", kind: "terminal", title: "Terminal", ended: false },
        { id: "files", kind: "files" },
      ],
    },
  };
  mac.sessions.get("tide").said =
    "The page now opens with the next high water. I also tried it on an iPhone and a Pixel.";
  const all = mac.logs.get(mac.globalId)!;
  all.events = (["scene", "music", "shader", "plan", "ios", "android"].flatMap(app) as Any[]).map((e, i) => ({
    seq: i + 1,
    at: t,
    ...e,
  }));
  all.state.bench = {
    canReopen: false,
    tabs: Object.keys(APPS)
      .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
      .map(appTab),
  };
  mac.hello.global = {
    ...mac.hello.global,
    session: { ...mac.hello.global.session, cwd: "/Users/mara" },
    bench: all.state.bench,
  };
  mac.hello.servers = Object.entries(APPS).map(([id, a]) => ({
    name: a.server,
    target: `npx ${id}`,
    pairs: [],
    status: "ready",
    entries: [{ tool: a.tool, title: a.title, alone: true }],
  }));
  mac.hello.computers = ["linux", "mini"].map((id) => ({ id, name: computers[id]!.hello.config.name, online: true }));
  mac.hello.webEngines = { found: [{ id: "brave", name: "Brave" }], own: { isInstalled: false, bytes: 121_176_633 } };
}

/* What the page of the project looks like, for every frame that shows it. */
const watchers = new Map<Window, () => void>();
const wear = () => {
  for (const [w, f] of watchers)
    try {
      if (w.closed || !w.parent) watchers.delete(w);
      else f();
    } catch {
      watchers.delete(w);
    }
};
const tide = { css: "", reminded: false },
  rules = new Map<string, string>();
const PARTS: [RegExp, string, string][] = [
  [/head(ing|line)|title|h1|high water|next/i, "#next", "The heading"],
  [/button|remind/i, "#remind", "The button"],
  [/curve|chart|graph|wave/i, "#curve", "The curve"],
  [/table|list|times/i, "#table", "The list of times"],
  [/background|page/i, "body", "The page"],
];
const COLOURS: Record<string, string> = {
  blue: "#0a6cdf",
  red: "#d8372b",
  green: "#1f8a4c",
  purple: "#6b4fd8",
  orange: "#e8720c",
  coral: "#ff7a59",
  pink: "#e0478f",
  yellow: "#e0a800",
  teal: "#0f766e",
  black: "#111",
  dark: "#10302f",
  white: "#fff",
};
function change(words: string, selector?: string) {
  const [, at, name] =
    PARTS.find(([, s]) => selector?.includes(s)) ??
    (selector ? ([0, selector, "That"] as const) : undefined) ??
    PARTS.find(([r]) => r.test(words)) ??
    PARTS[0]!;
  const colour = Object.keys(COLOURS).find((c) => new RegExp(`\\b${c}\\b`, "i").test(words)),
    ground = at === "#remind" || at === "#curve" || at === "body" || at === "#table";
  const rule = colour
    ? [`${ground ? "background" : "color"}:${COLOURS[colour]}!important`, `is ${colour} now`]
    : /big|larg|huge/i.test(words)
      ? [at === "#next" ? "font-size:56px" : "transform:scale(1.03);font-size:19px", "is larger now"]
      : /small/i.test(words)
        ? ["font-size:28px", "is smaller now"]
        : /remove|hide|delete|without/i.test(words)
          ? ["display:none!important", "is gone"]
          : /round/i.test(words)
            ? ["border-radius:40px", "is rounder now"]
            : undefined;
  if (!rule) return undefined;
  const was = rules.get(at!);
  rules.set(at!, `${was ? `${was};` : ""}${rule[0]}`);
  return {
    said: `${name} ${rule[1]}.`,
    css: rule[0]!,
    at: at!,
    apply: () => {
      tide.css = [...rules].map(([s, r]) => `${s}{${r}}`).join("\n");
      wear();
    },
  };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* A chat on the MacBook whose agent uses the screen of another computer, once that is named with an @. */
const ACROSS = "across";
/** Only the frame that shows it needs it, so it is in no other list before. */
function bringAcross() {
  if (mac.sessions.has(ACROSS)) return;
  const at = Date.now() - 4 * MIN;
  const said = "The reminder is in. The button changes its words once it is set, and all 42 tests pass.";
  mac.logs.set(ACROSS, {
    state: {
      ...EMPTY,
      bench: {
        canReopen: false,
        tabs: [{ id: "screen-linux", kind: "screen", of: computers.linux!.globalId, name: "Linux box" }],
      },
    },
    events: [
      { type: "prompt", content: [{ type: "text", text: "Add a reminder before low water" }] },
      {
        type: "update",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "r1",
          title: "Edit Today.tsx",
          kind: "edit",
          status: "completed",
        },
      },
      {
        type: "update",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "r2",
          title: "bun test",
          kind: "execute",
          status: "completed",
        },
      },
      { type: "update", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: said } } },
      { type: "turn_end", stopReason: "end_turn" },
    ].map((e, i) => ({ seq: i + 1, at: at + i * 900, ...e })),
  });
  mac.line(ACROSS, {
    id: ACROSS,
    agent: "claude",
    cwd: "/Users/mara/code/tidebook",
    title: "Remind me of low water",
    status: "idle",
    createdAt: at,
    said,
  });
}

const NAMED: [pattern: RegExp, key: string][] = [
  [/@linux box\b/i, "linux"],
  [/@mac mini\b/i, "mini"],
];
const namedIn = (words: string) => NAMED.find(([pattern]) => pattern.test(words))?.[1];
/** What the agent asks the person, by the id of the request, until there is an answer. */
const asked = new Map<string, (isYes: boolean) => void>();
/** The computers a chat may use. As in the app, one asks once. */
const allowed = new Set<string>();

async function moveTo(desk: Desk, name: string, over: () => boolean) {
  const goal = desk.spot(name);
  for (let i = 0; i < 90 && !over(); i++) {
    const { x, y } = desk.at();
    const [dx, dy] = [goal.x - x, goal.y - y];
    if (Math.hypot(dx, dy) < 0.003) break;
    desk.move(x + dx * 0.13, y + dy * 0.13);
    await pause(16);
  }
}

/** Opens the page there and presses its button, on the screen that is beside the chat. */
async function useOther(pc: Computer, id: string, key: string, over: () => boolean) {
  const { name } = computers[key]!.hello.config;
  const desk = desks[key]!;
  let count = 0;
  const step = async (title: string, act: () => Promise<unknown>) => {
    const toolCallId = `o${Date.now()}${count++}`;
    const update = { toolCallId, title, kind: "other" };
    pc.log(id, { type: "update", update: { sessionUpdate: "tool_call", ...update, status: "in_progress" } });
    await act();
    pc.log(id, { type: "update", update: { sessionUpdate: "tool_call_update", ...update, status: "completed" } });
  };
  const { bench } = pc.logs.get(id)!.state;
  const tab = { id: `screen-${key}`, kind: "screen", of: computers[key]!.globalId, name };
  if (!bench.tabs.some((one: Any) => one.id === tab.id))
    pc.state(id, { bench: { ...bench, tabs: [...bench.tabs, tab] } });

  if (!allowed.has(`${id} ${key}`)) {
    const requestId = `use-${Date.now()}`;
    const title = `Use ${name}`;
    const options = [
      { optionId: "y", name: "Allow in this chat", kind: "allow_always" },
      { optionId: "n", name: "Decline", kind: "reject_once" },
    ];
    const text = `The agent wants to see the apps on ${name}, click in them and type. That holds for every app, in this chat, until you press Stop.`;
    const answer = new Promise<boolean>((ok) => asked.set(requestId, ok));
    pc.log(id, {
      type: "permission",
      requestId,
      toolCall: { toolCallId: requestId, title, content: [{ type: "content", content: { type: "text", text } }] },
      options,
    });
    pc.line(id, { status: "waiting", asking: { requestId, at: Date.now(), text: title } });
    if (!(await answer)) return `All right, I leave ${name} alone.`;
    allowed.add(`${id} ${key}`);
    pc.line(id, { status: "running", asking: undefined });
  }
  demo.onUse(tab.id);
  await desk.wake();
  // That computer says who uses it, and the tab with its screen shows it.
  computers[key]!.tell({ event: "computer_use", using: { sessionId: id } });
  desk.showPointer(true);
  await pause(500);
  const press = async (spot: string) => {
    await moveTo(desk, spot, over);
    if (over()) return;
    const { x, y } = desk.at();
    await pause(180);
    desk.button(true, 1, x, y);
    desk.button(false, 1, x, y);
    await pause(700);
  };
  await step("Look at a window", () => pause(600));
  if (over()) return "";
  if (!desk.shown().includes("tide")) await step("Open an app", () => press("dock"));
  if (over()) return "";
  const was = desk.isReminded();
  await step("Click", () => press("remind"));
  await step("Look at a window", () => pause(500));
  return desk.isReminded() === was
    ? `The page is open on ${name}, beside this chat.`
    : `It works on ${name} too: the page opens there, and the button ${desk.isReminded() ? "says that the reminder is set" : "is back to how it was"}. You see that screen beside this chat.`;
}

async function say(pc: Computer, id: string, words: string) {
  const turn = turns.get(id);
  for (const part of words.match(/\S+\s*/g) ?? []) {
    if (turns.get(id) !== turn) return;
    pc.log(id, {
      type: "update",
      update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: part } },
    });
    await pause(34);
  }
}
const turns = new Map<string, number>();
/** `promptId`: by it the app knows its own message again, which it already shows. */
async function answer(pc: Computer, id: string, prompt: Any[], promptId?: string) {
  const turn = (turns.get(id) ?? 0) + 1;
  turns.set(id, turn);
  const over = () => turns.get(id) !== turn;
  let words = "",
    selector: string | undefined;
  for (const p of prompt)
    if (p.type === "text") {
      const s: Any = readSelection(p.text);
      if (s && "element" in s) {
        words += ` ${s.comment}`;
        selector = s.element.selector;
      } else words += ` ${s ? s.text : p.text}`;
    }
  const other = pc === mac ? namedIn(words) : undefined;
  const mentions = other
    ? [{ name: computers[other]!.hello.config.name.toLowerCase(), kind: "computer" as const }]
    : [];
  pc.log(id, {
    type: "prompt",
    id: promptId,
    content: prompt.map((p) =>
      p.type === "text" ? withMentions(p, mentions) : p.type === "image" ? p : { type: "text", text: p.name ?? p.path },
    ),
  });
  pc.line(id, { status: "running", archivedAt: undefined });
  await pause(700);
  if (over()) return;
  const isTide = pc === mac && pc.sessions.get(id)?.cwd.includes("tidebook"),
    done = isTide || selector ? change(words, selector) : undefined;
  if (other) {
    const said = await useOther(pc, id, other, over);
    computers[other]!.tell({ event: "computer_use", using: null });
    desks[other]!.showPointer(false);
    if (over()) return;
    await say(pc, id, said);
  } else if (done) {
    await say(pc, id, "I'll change that in the page's styles. ");
    if (over()) return;
    const call = `t${Date.now()}`;
    pc.log(id, {
      type: "update",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: call,
        title: "Edit page.css",
        kind: "edit",
        status: "in_progress",
      },
    });
    await pause(700);
    const rule = `\n${done.at} {\n  ${done.css.replaceAll(";", ";\n  ").replaceAll("!important", "")};\n}\n`;
    files["src/page.css"] += rule;
    pc.log(id, {
      type: "update",
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: call,
        status: "completed",
        content: [
          { type: "diff", path: "/Users/mara/code/tidebook/src/page.css", oldText: "}\n", newText: `}\n${rule}` },
        ],
      },
    });
    done.apply();
    await pause(350);
    await say(pc, id, `\n\n${done.said} You see it in the page beside this chat, on the computer and on the phone.`);
  } else
    await say(
      pc,
      id,
      "This is an example on a website, so there is no agent behind it. It can do a few things all the same: try “make the heading blue”, “a larger button” or “hide the list”. With Veynode on your computer, your own agent answers here.",
    );
  if (over()) return;
  pc.log(id, { type: "turn_end", stopReason: "end_turn" });
  const said = pc.logs
    .get(id)!
    .events.filter((e) => e.type === "update" && e.update.sessionUpdate === "agent_message_chunk")
    .slice(-30)
    .map((e) => e.update.content.text)
    .join("")
    .trim();
  pc.line(id, { status: "idle", said });
}

const SHELL: Record<string, string> = {
  ls: "README.md  package.json  src",
  "ls src": "Today.tsx  next.ts  page.css  tides.ts",
  pwd: "/Users/mara/code/tidebook",
  "bun test": "\x1b[32m 42 pass\x1b[0m\r\n 0 fail\r\nRan 42 tests across 6 files. \x1b[2m[118ms]\x1b[0m",
  "git log --oneline":
    "\x1b[33mda347ce\x1b[0m Give wide windows a margin\r\n\x1b[33m534418f\x1b[0m Read the turns of the tide from the station\r\n\x1b[33m8d39146\x1b[0m Show the tide table",
  help: "Try: ls, git status, git log --oneline, bun test, vn",
  vn: "Veynode is running. Open http://localhost:11422",
};
class Shell {
  text = "";
  at = 1;
  line = "";
  cols = 80;
  rows = 24;
  constructor() {
    this.print(
      `${PROMPT}bun run dev\r\n\x1b[2m$ vite\x1b[0m\r\n\r\n  \x1b[32m\x1b[1mVITE\x1b[0m ready in 214 ms\r\n\r\n  \x1b[32m➜\x1b[0m  Local:   \x1b[36mhttp://localhost:4173/\x1b[0m\r\n\r\n${PROMPT}`,
    );
  }
  subs = new Set<(bytes: Uint8Array, at: number) => void>();
  print(s: string) {
    const b = new TextEncoder().encode(s);
    this.text += s;
    this.at += b.length;
    for (const f of this.subs) f(b, this.at);
  }
  type(s: string) {
    for (const ch of s)
      if (ch === "\r") {
        const l = this.line.trim();
        this.line = "";
        const said =
          l === "git status"
            ? committed
              ? "nothing to commit, working tree clean"
              : "\x1b[31m modified:   src/Today.tsx\r\n modified:   src/page.css\x1b[0m\r\n\x1b[31m new file:   src/next.ts\x1b[0m"
            : l === "clear"
              ? "\x1b[2J\x1b[H"
              : l
                ? (SHELL[l] ?? `${l.split(" ")[0]}: this terminal is an example. Try help`)
                : "";
        this.print(`\r\n${said}${said && l !== "clear" ? "\r\n" : ""}${PROMPT}`);
      } else if (ch === "\x7f") {
        if (this.line) {
          this.line = this.line.slice(0, -1);
          this.print("\b \b");
        }
      } else if (ch === "\x03") {
        this.line = "";
        this.print(`^C\r\n${PROMPT}`);
      } else if (ch >= " ") {
        this.line += ch;
        this.print(ch);
      }
  }
}
const PROMPT = "\x1b[1;36m~/code/tidebook\x1b[0m \x1b[2mmaster\x1b[0m \x1b[32m❯\x1b[0m ";
const shells = new Map<string, Shell>(),
  shellOf = (id: string) => {
    let s = shells.get(id);
    if (!s) shells.set(id, (s = new Shell()));
    return s;
  };

const refuse = (why = "This is an example on a website, so this does nothing here") => {
  throw new Error(why);
};
const find = (pc: Computer, id: string) => pc.logs.get(id) ?? refuse("This chat is not there any more");
const setBench = (pc: Computer, id: string, tabs: Any[], canReopen = pc.closed.length > 0) =>
  pc.state(id, { bench: { tabs, canReopen } });
const folders: Record<string, Any[]> = {
  "": [{ name: "src", folder: true }, { name: "README.md" }],
  src: ["Today.tsx", "next.ts", "page.css", "tides.ts"].map((name) => ({ name })),
};

/** What was said in a chat: an answer comes in pieces. */
function messagesOf(events: Any[]): { seq: number; at: number; text: string }[] {
  const all: { seq: number; at: number; text: string }[] = [];
  let open = false;
  for (const { seq, at, type, content, update } of events) {
    const said = type === "update" && update.sessionUpdate === "agent_message_chunk" ? update.content.text : undefined;
    if (said && open) all.at(-1)!.text += said;
    else if (said) all.push({ seq, at, text: said });
    else if (type === "prompt") all.push({ seq, at, text: content.map((block: Any) => block.text ?? "").join("\n") });
    // What goes on with a step of its work is drawn where that is.
    if (update?.sessionUpdate !== "tool_call_update") open = Boolean(said);
  }
  return all;
}

const methods: Record<string, (p: Any, pc: Computer, c: Conn) => Any> = {
  "agent/list": (_, pc) => pc.agents,
  "agent/store": () => [],
  "store/apps": () => [],
  "store/picture": () => null,
  "session/search": () => ({ found: [] }),
  "session/find": ({ sessionId, text, orMost }, pc) => {
    const words = wordsIn(text);
    const said = messagesOf(find(pc, sessionId).events).map(({ seq, at, text }) => {
      const low = folded(text);
      return { seq, at, has: words.filter((word) => low.includes(word)).length };
    });
    const most = Math.max(1, ...(orMost ? said.map(({ has }) => has) : [words.length]));
    return { found: said.flatMap(({ seq, at, has }) => (has === most ? [{ seq, at }] : [])) };
  },
  "agent/size": () => null,
  "agent/sign_ins": () => [],
  "session/open": ({ sessionId, after }, pc, c) => {
    const { state, events } = find(pc, sessionId);
    c.open.add(sessionId);
    return { state, events: events.filter((e: Any) => e.seq > after) };
  },
  "session/earlier": () => ({ events: [] }),
  "session/later": () => ({ events: [] }),
  "session/pick": () => [],
  "session/leave": ({ sessionId }, _, c) => void c.open.delete(sessionId),
  "session/pause": () => null,
  "session/call": ({ sessionId, toolCallId }, pc) =>
    find(pc, sessionId).events.filter((e: Any) => e.update?.toolCallId === toolCallId),
  "session/create": ({ agent, cwd }, pc) => {
    const id = `new-${++pc.count}`,
      s = {
        id,
        agent,
        cwd: cwd ?? "/Users/mara/code/tidebook",
        title: "New chat",
        status: "idle",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    pc.sessions.set(id, s);
    pc.logs.set(id, { state: structuredClone(EMPTY), events: [] });
    return s;
  },
  "session/prompt": ({ sessionId, prompt, id }, pc) => {
    find(pc, sessionId);
    const s = pc.sessions.get(sessionId);
    if (s.title === "New chat")
      pc.line(sessionId, {
        title: String(prompt.find((p: Any) => p.type === "text")?.text ?? "New chat").slice(0, 48),
      });
    void answer(pc, sessionId, prompt, id);
  },
  "session/prompts": ({ sessionId }, pc) =>
    find(pc, sessionId)
      .events.filter((e: Any) => e.type === "prompt")
      .map((e: Any) => e.content[0]?.text ?? ""),
  "session/cancel": ({ sessionId }, pc) => {
    for (const [requestId, tell] of asked) {
      asked.delete(requestId);
      tell(false);
    }
    turns.set(sessionId, (turns.get(sessionId) ?? 0) + 1);
    pc.log(sessionId, { type: "turn_end", stopReason: "cancelled" });
    pc.line(sessionId, { status: "idle", asking: undefined });
  },
  "session/answer": ({ sessionId, requestId, answer }, pc) => {
    pc.log(sessionId, { type: "answer", requestId, answer });
    const yes = answer.kind === "option" && answer.optionId === "y";
    const tell = asked.get(requestId);
    if (tell) {
      asked.delete(requestId);
      pc.line(sessionId, { status: "running", asking: undefined });
      return tell(yes);
    }
    pc.line(sessionId, { status: "running", asking: undefined });
    void (async () => {
      if (yes) {
        pc.log(sessionId, {
          type: "update",
          update: { sessionUpdate: "tool_call_update", toolCallId: "p", status: "in_progress" },
        });
        await pause(1300);
        pc.log(sessionId, {
          type: "update",
          update: {
            sessionUpdate: "tool_call_update",
            toolCallId: "p",
            status: "completed",
            content: [{ type: "content", content: { type: "text", text: "Built in 1.2 s\nPreview is up" } }],
          },
        });
      } else
        pc.log(sessionId, {
          type: "update",
          update: { sessionUpdate: "tool_call_update", toolCallId: "p", status: "failed" },
        });
      const said = yes
        ? "The preview is up. The live site stays as it was."
        : "All right, I leave it. The build is ready when you want it.";
      await say(pc, sessionId, said);
      pc.log(sessionId, { type: "turn_end", stopReason: "end_turn" });
      pc.line(sessionId, { status: "idle", said });
    })();
  },
  "session/rename": ({ sessionId, title }, pc) => pc.line(sessionId, { title }),
  "session/icon": ({ sessionId, icon }, pc) => pc.line(sessionId, { icon: icon ?? undefined }),
  "session/archive": ({ sessionId, archived }, pc) =>
    pc.line(sessionId, { archivedAt: archived ? Date.now() : undefined }),
  "session/pin": ({ sessionId, pinned }, pc) => pc.line(sessionId, { pinnedAt: pinned ? Date.now() : undefined }),
  "session/remove": ({ sessionId }, pc) => {
    pc.sessions.delete(sessionId);
    pc.logs.delete(sessionId);
    pc.tell({ event: "session_removed", sessionId });
  },
  "session/context": () => null,
  "session/quota": () => null,
  "session/see_tasks": () => null,
  "history/list": () => ({ sessions: [], more: false, reading: false }),
  "bench/open": ({ sessionId, instead, ...what }, pc) => {
    const { tabs } = find(pc, sessionId).state.bench,
      one = tabs.find(
        (t: Any) =>
          (what.kind === "own" && t.kind === "own") ||
          (["files", "details", "desktop"].includes(what.kind) && t.kind === what.kind) ||
          (what.kind === "file" && t.path === what.path) ||
          (what.kind === "app" && t.appId === what.appId) ||
          (what.kind === "screen" && t.of === what.of),
      );
    if (one) return one.id;
    const id =
      what.kind === "own"
        ? "git"
        : ["files", "details", "desktop"].includes(what.kind)
          ? what.kind
          : `${what.kind}-${++pc.count + 100}`;
    const app =
      what.kind === "app"
        ? what.appId
        : what.kind === "entry"
          ? Object.keys(APPS).find((k) => APPS[k].server === what.server)
          : undefined;
    const tab = app
      ? (tabs.find((t: Any) => t.appId === app) ?? appTab(app))
      : what.kind === "terminal"
        ? { id, kind: "terminal", title: "Terminal", ended: false }
        : what.kind === "web"
          ? { id, kind: "web", url: what.url ?? "" }
          : what.kind === "own"
            ? { id, kind: "own", app: "git" }
            : what.kind === "chat"
              ? refuse()
              : { id, ...what };
    if (tabs.includes(tab)) return tab.id;
    if (app && !find(pc, sessionId).events.some((e: Any) => e.app?.id === app))
      pc.log(
        sessionId,
        {
          type: "app",
          app: {
            id: app,
            server: APPS[app].server,
            tool: APPS[app].tool,
            title: APPS[app].title,
            input: APPS[app].input,
            view: app,
          },
        },
        { type: "app_result", appId: app, result: APPS[app].result ?? (data as Any).apps[app].result },
      );
    setBench(
      pc,
      sessionId,
      tabs.some((t: Any) => t.id === instead) ? tabs.map((t: Any) => (t.id === instead ? tab : t)) : [...tabs, tab],
    );
    return tab.id;
  },
  "bench/close": ({ sessionId, tabIds }, pc) => {
    const { tabs } = find(pc, sessionId).state.bench;
    pc.closed.push(...tabs.filter((t: Any) => tabIds.includes(t.id)).map((tab: Any) => ({ sessionId, tab })));
    setBench(
      pc,
      sessionId,
      tabs.filter((t: Any) => !tabIds.includes(t.id)),
      true,
    );
  },
  "bench/reopen": ({ sessionId }, pc) => {
    const one = pc.closed.pop();
    if (!one) return refuse("No tab was closed");
    setBench(pc, sessionId, [...find(pc, sessionId).state.bench.tabs, one.tab]);
    return one.tab.id;
  },
  "bench/move": ({ sessionId, tabId, to }, pc) => {
    const tabs = [...find(pc, sessionId).state.bench.tabs],
      i = tabs.findIndex((t) => t.id === tabId);
    if (i >= 0) {
      tabs.splice(to, 0, ...tabs.splice(i, 1));
      setBench(pc, sessionId, tabs);
    }
  },
  "bench/send": ({ sessionId, tabId, to }, pc) => {
    const from = find(pc, sessionId).state.bench.tabs,
      tab = from.find((t: Any) => t.id === tabId);
    if (!tab) return refuse("This tab is not there");
    setBench(
      pc,
      sessionId,
      from.filter((t: Any) => t !== tab),
    );
    setBench(pc, to, [...find(pc, to).state.bench.tabs, tab]);
    if (tab.appId) {
      const e = find(pc, sessionId).events.filter((e: Any) => e.app?.id === tab.appId || e.appId === tab.appId);
      pc.log(to, ...e.map(({ seq: _s, at: _a, ...x }: Any) => x));
    }
    return tabId;
  },
  "terminal/open": ({ tabId, channel, after, cols, rows }, _, c) => {
    const shell = shellOf(tabId);
    Object.assign(shell, { cols, rows });
    c.terminals.set(channel, tabId);
    const send = (bytes: Uint8Array, position: number) =>
      c.terminals.has(channel)
        ? c.bytes(channel, packOutput({ position, cols: shell.cols, rows: shell.rows, answers: false, bytes }))
        : void shell.subs.delete(send);
    shell.subs.add(send);
    send(after ? new Uint8Array() : new TextEncoder().encode(shell.text), shell.at);
  },
  "terminal/resize": ({ channel, cols, rows }, _, c) => {
    const id = c.terminals.get(channel);
    if (id) {
      const s = shellOf(id);
      Object.assign(s, { cols, rows });
      for (const f of s.subs) f(new Uint8Array(), s.at);
    }
  },
  "desktop/open": ({ channel }, pc, c) => {
    if (!pc.desk) return refuse("This computer has no desktop in the example");
    let n = 0,
      waits = false;
    const id = SCREENS.indexOf(pc.key);
    const paint = () => {
      if (waits) return;
      waits = true;
      setTimeout(() => {
        waits = false;
        if (!c.screens.has(channel)) return;
        const f = new Uint8Array(33),
          v = new DataView(f.buffer);
        v.setUint32(0, 0x4e534c31);
        v.setUint8(4, 1);
        v.setUint8(5, 1);
        v.setUint16(6, 1);
        v.setUint32(8, 1);
        v.setUint32(12, ++n);
        v.setUint16(20, 1920);
        v.setUint16(22, 1200);
        f[32] = id;
        c.bytes(channel, f);
      }, 16);
    };
    c.screens.set(channel, paint);
    void pc.desk.wake();
    setTimeout(paint, 60);
    // It can be heard. No microphone: a website has no business asking for it.
    const message = (type: number, flags: number, body: Uint8Array) => {
      const f = new Uint8Array(20 + body.length),
        v = new DataView(f.buffer);
      v.setUint32(0, 0x4e534c31);
      v.setUint8(4, 1);
      v.setUint8(5, type);
      v.setUint16(6, flags);
      v.setUint32(8, 1);
      v.setUint32(16, body.length);
      f.set(body, 20);
      c.bytes(channel, f);
    };
    c.sounds.set(
      channel,
      makeSound((pcm) => {
        const body = new Uint8Array(8 + pcm.length);
        body.set(pcm, 8);
        message(8, 1, body);
      }),
    );
    setTimeout(() => {
      if (c.screens.has(channel)) message(10, 0, new Uint8Array([1]));
    }, 80);
    return { system: pc.desk.system, windows: false, displays: [] };
  },
  "desktop/picture": async (_, pc) => {
    if (!pc.desk) return refuse();
    await pc.desk.wake();
    const c = document.createElement("canvas"),
      by = 0.5;
    c.width = 1920 * by;
    c.height = 1200 * by;
    const t = c.getContext("2d")!;
    t.imageSmoothingQuality = "high";
    t.drawImage(pc.desk.canvas, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.92).split(",")[1], mimeType: "image/jpeg" };
  },
  "desktop/clipboard": ({ text }, pc) => {
    if (text !== undefined) copied.set(pc.key, text);
    return copied.get(pc.key) ?? "bun run import";
  },
  "desktop/windows": () => [],
  "desktop/apps": () => [],
  "web/open": () => ({ engine: "brave", isYours: false }),
  "web/moved": () => null,
  "web/icon": () => null,
  "web/sites": () => [],
  "channel/close": ({ channel }, _, c) => {
    c.sounds.get(channel)?.stop();
    c.sounds.delete(channel);
    c.screens.delete(channel);
    c.terminals.delete(channel);
  },
  "channel/ack": () => null,
  "app/open": async ({ appId }) => ({
    url: "http://app.localhost/app?csp=%7B%7D",
    html: (await pageOf(appId)) + WHEEL,
    mayCopy: false,
    wantsMicrophone: false,
  }),
  "app/call": ({ appId, tool, arguments: a }) => {
    if (appId === "git") return gitCall(tool, a);
    if (tool === "simulator") {
      const one =
        appId === "ios"
          ? { id: "i", name: "iPhone 17e", system: "iOS 27.3", running: true, folds: false }
          : { id: "a", name: "Pixel 9", system: "Android 16", running: true, isReal: false };
      return { content: [], structuredContent: { [appId === "ios" ? "simulators" : "devices"]: [one], shown: one.id } };
    }
    if (tool === "watch") return { content: [], structuredContent: { address: "", ticket: "" } };
    if (tool === APPS[appId]?.tool) return (data as Any).apps[appId].result;
    return refuse();
  },
  "app/read": async ({ uri }) => {
    const name = /language\/(\w+)$/.exec(uri)?.[1];
    return name ? JSON.parse(await pageOf(`${name}.json`)) : refuse();
  },
  "app/note": () => null,
  "config/set": (p, pc) => {
    const { config } = pc.hello;
    pc.hello.config = {
      ...config,
      ...p,
      terminal: { ...config.terminal, ...p.terminal },
      web: { ...config.web, ...p.web },
    };
    for (const k of ["icon", "name"]) if (p[k] === null) delete pc.hello.config[k];
    pc.tell({ event: "config", config: pc.hello.config });
  },
  "folder/icon": ({ path, icon }, pc) => {
    const all = { ...pc.hello.folderIcons };
    if (icon) all[path] = icon;
    else delete all[path];
    pc.hello.folderIcons = all;
    pc.tell({ event: "folder_icons", folderIcons: all });
  },
  "computer_use/status": () => ({ available: true, missing: [], program: "/usr/local/bin/vn" }),
  "disk/status": () => null,
  "computer_use/stop": () => {
    if (mac.sessions.get(ACROSS)?.status === "running")
      methods["session/cancel"]!({ sessionId: ACROSS }, mac, undefined as Any);
  },
  "server/logo": ({ name }) => {
    const id = Object.keys(APPS).find((k) => APPS[k].server === name);
    return id ? ((data as Any).apps[id]?.logo ?? null) : null;
  },
  "server/stay": () => null,
  "account/read": () => null,
  "notices/set": () => null,
  "notices/remove": () => null,
  "notices/attend": () => null,
  "file/list": ({ folders: asked, known }) =>
    known
      ? new Promise(() => {})
      : { version: "1", folders: asked.map((path: string) => ({ path, entries: folders[path] ?? [] })) },
  "file/read": ({ path, known }) => {
    const name = path.replace("/Users/mara/code/tidebook/", "");
    const text = files[name];
    const version = String(text?.length ?? 0);
    return known === version
      ? new Promise(() => {})
      : text === undefined
        ? { kind: "missing", version }
        : { kind: "text", version, text, cut: false };
  },
  "file/find": ({ text }) => ({
    paths: Object.keys(files).filter((f) =>
      text
        .toLowerCase()
        .split(/\s+/)
        .every((w: string) => f.toLowerCase().includes(w)),
    ),
    more: false,
  }),
  "folder/list": ({ path }) => ({
    path: path ?? "/Users/mara",
    parent: path && path !== "/Users/mara" ? path.replace(/\/[^/]+$/, "") : null,
    folders: (!path || path === "/Users/mara" ? ["code"] : path.endsWith("/code") ? ["docs", "tidebook"] : []).map(
      (name) => ({ name, path: `${path ?? "/Users/mara"}/${name}` }),
    ),
  }),
};
const waiting: (() => void)[] = [];
function gitCall(tool: string, a: Any): Any {
  const at = committed ? (data as Any).git.after : (data as Any).git.before,
    wear = (v: Any) =>
      committed
        ? JSON.parse(JSON.stringify(v).replaceAll("MESSAGE", JSON.stringify(committed.message).slice(1, -1)))
        : v;
  if (tool === "commit") {
    if (a.paths && a.paths.length < 3) return refuse("In this example all three files go together");
    committed = { message: a.message };
    for (const f of waiting.splice(0)) f();
    return gitCall("changes", {});
  }
  // Who knows how it is hears of it only once it is different.
  if (tool === "changes" && a.known === at.changes.structuredContent.state)
    return new Promise((r) => waiting.push(() => r(gitCall(tool, {}))));
  const one = at[`${tool} ${a.scope ?? a.commit ?? ""} ${a.path ?? ""}`.trim()];
  return one ? wear(one) : refuse();
}

let lastAcross = "";
export const demo = {
  tide,
  remind: () => {
    tide.reminded = !tide.reminded;
    wear();
  },
  onTide: (w: Window, f: () => void) => void watchers.set(w, f),
  screen: (n: number) => desks[SCREENS[n]!]!.canvas,
  ask: (words: string) => {
    if (mac.sessions.get("tide").status === "idle") void answer(mac, "tide", [{ type: "text", text: words }]);
  },
  bringAcross,
  /** Whether it has been asked for something there. */
  isAcross: () => mac.sessions.get(ACROSS)?.status !== "idle" || turns.has(ACROSS),
  /** The same, asked by a button of the page. */
  askAcross: (words: string) => {
    bringAcross();
    if (mac.sessions.get(ACROSS).status !== "idle") {
      if (words === lastAcross) return;
      methods["session/cancel"]!({ sessionId: ACROSS }, mac, undefined as Any);
    }
    lastAcross = words;
    void answer(mac, ACROSS, [{ type: "text", text: words }]);
  },
  /** Hears which tab has the screen that the agent is about to use. */
  onUse: (_tab: string) => {},
  allow: () => {
    const { asking } = mac.sessions.get("publish");
    if (asking)
      methods["session/answer"]!(
        { sessionId: "publish", requestId: asking.requestId, answer: { kind: "option", optionId: "y" } },
        mac,
        undefined as Any,
      );
  },
  global: () => mac.globalId,
  publish: () => mac.sessions.get("publish").status,
  waits: () => !!mac.sessions.get("publish").asking,
  desk: (key: string) => desks[key]!.shown(),
  pointer: (key: string) => desks[key]!.at(),
  spot: (key: string, name: string) => desks[key]!.spot(name),
  unknown: [] as string[],
  connect: (computer: string | undefined, hear: (data: string | Uint8Array) => void, phone: boolean, to = "") => {
    const pc = computers[computer ?? "mac"]!;
    let over = false;
    const later = (d: string | Uint8Array) =>
      queueMicrotask(() => {
        if (!over)
          try {
            hear(d);
          } catch (e) {
            console.error(e);
          }
      });
    const c: Conn = {
      tell: (m) => later(JSON.stringify(m)),
      bytes: (ch, p) => later(packFrame(ch, p)),
      open: new Set(),
      screens: new Map(),
      sounds: new Map(),
      terminals: new Map(),
      phone,
    };
    pc.conns.add(c);
    setTimeout(() =>
      c.tell({
        ...pc.hello,
        // With one App only, the other computers are at the top of what an @ offers.
        ...(pc === mac && to.includes(ACROSS) && { servers: pc.hello.servers.slice(0, 1) }),
        sessions: [...pc.sessions.values()].filter((s) => s.title !== "New chat"),
        computers: pc === mac ? pc.hello.computers : [],
      }),
    );
    return {
      close: () => {
        over = true;
        pc.conns.delete(c);
        for (const one of c.sounds.values()) one.stop();
      },
      hear: async (d: string | ArrayBuffer | Uint8Array) => {
        if (typeof d !== "string") {
          const { channel, payload } = readFrame(new Uint8Array(d as Any)),
            id = c.terminals.get(channel);
          if (id) return shellOf(id).type(new TextDecoder().decode(payload));
          const sound = c.sounds.get(channel);
          if (payload[5] === 11) return sound?.turn((payload[20]! & 2) !== 0);
          if (!c.screens.has(channel) || !pc.desk || payload.length < 36 || payload[5] !== 3) return;
          const v = new DataView(payload.buffer, payload.byteOffset),
            type = v.getUint8(20),
            code = v.getUint16(22),
            value = v.getInt32(24),
            x = v.getUint16(28) / 65535,
            y = v.getUint16(30) / 65535;
          if (type === 4) sound?.tick("press");
          else if (type === 1 || type === 8) sound?.tick("key");
          if ((type === 1 || type === 2) && (code === 225 || code === 229)) return pc.desk.shift(type === 1);
          if (type === 3) pc.desk.move(x, y);
          else if (type === 4 || type === 5) pc.desk.button(type === 4, code, x, y);
          else if (type === 6 && !code) pc.desk.wheel(value / 120);
          else if (type === 8) pc.desk.type(String.fromCodePoint(value));
          else if (type === 1) {
            const ch =
              code >= 4 && code <= 29
                ? String.fromCharCode(93 + code)
                : code >= 30 && code <= 39
                  ? "1234567890"[code - 30]!
                  : ({ 40: "\n", 42: "\b", 44: " ", 45: "-", 54: ",", 55: ".", 56: "/" } as Any)[code];
            if (ch) pc.desk.type(ch);
          }
          return;
        }
        const { id, method } = JSON.parse(d);
        (demo as Any).seen?.push(method);
        try {
          const { params } = parseRequest(d);
          if (!methods[method]) demo.unknown.push(method);
          const result = await (methods[method] ?? (() => refuse()))(params, pc, c);
          c.tell({ id, result: result ?? null });
        } catch (e) {
          c.tell({ id, error: (e as Error).message });
        }
      },
    };
  },
};
// Each visit begins silent.
try {
  for (const key of Object.keys(localStorage)) if (key.endsWith("desktop-sound")) localStorage.removeItem(key);
} catch {}
(window as Any).demo = demo;
