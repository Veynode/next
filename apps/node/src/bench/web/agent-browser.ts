import { beginning } from "@veynode/protocol/printed";
import type { Server, ServerWebSocket } from "bun";
import { tmpdir } from "node:os";
import { Script } from "node:vm";

import { codeOf } from "../../programs";
import type { BrowserEvent, Fields } from "./cdp";

/** What Veynode brings of agent-browser: the program, and the folder with what it tells agents of itself. */
export type AgentBrowserProgram = { program: string; skills: string };

/** The page of a tab, for a program that speaks the DevTools protocol itself. */
export type Reached = {
  targetId: string;
  /** Whether that is still the page of the tab. */
  isThere: () => Promise<boolean>;
  /** Begins a session with it. */
  attach: () => Promise<string>;
  send: (method: string, params: Fields, sessionId: string) => Promise<Fields>;
  leave: () => void;
};

/**
 * `isOpen`: a call runs. Between them nobody gets at the page by it. `isAway`: the page has gone to a site that the agent
 * may not use. `isFree` says which it may.
 */
type Line = {
  tabId: string;
  name: string;
  key: string;
  reached: Reached;
  isFree: (url: string) => boolean;
  isOpen: boolean;
  isAway: boolean;
  socket?: ServerWebSocket<Line>;
};
type Call = {
  cwd: string;
  ms: number;
  isFree: (url: string) => boolean;
  reach: (hear: (event: BrowserEvent) => void) => Promise<Reached>;
};
type Asked = { id: number; method: string; params?: Fields; sessionId?: string };

/** It keeps what it knows of a page for so long, such as a recording that runs. */
const IDLE_MS = 10 * 60_000;
const CLOSE_MS = 5000;
const MOST_TEXT = 30_000;

/** What leads it to another browser than the page's, or is about the program itself. */
const NOT_HERE = new Set([
  ...["connect", "close", "quit", "exit", "session", "state", "profiles", "install", "upgrade", "doctor"],
  ...["mcp", "dashboard", "stream", "chat", "plugin", "poppy", "inspect"],
  // It would keep passwords, and send what it has recorded without the page, where nobody is asked.
  ...["auth", "flow"],
]);
const NOT_AN_OPTION = new RegExp(
  `^(-p|--(${[
    "cdp|cdp-headers|auto-connect|session|session-name|namespace|profile|restore|state|provider|engine|executable-path",
    "extension|init-script|args|proxy|config|headed|relaunch|allow-file-access|idle-timeout|capabilities|device|capture",
  ].join("|")}))(=|$)`,
);
/** These say something of the program, and need no page. */
export const isAboutItself = ([command = ""]: string[]): boolean => /^(skills|--help|--version)$/.test(command);

/** `read` with an address gets that by itself, past what the person allows. These options of it have a value. */
const OF_READ = /^--(llms|filter|timeout|headers|max-output)$/;
const isAddress = (word: string, i: number, rest: string[]) =>
  /[.:/]/.test(word) && !word.startsWith("--") && !OF_READ.test(rest[i - 1] ?? "");

/** The words of a command, also of those in a batch. */
export const wordsOf = (args: string[]): string[] =>
  args[0] === "batch" ? args.flatMap((one) => one.split(/[\s"']+/).filter(Boolean)) : args;

/** Throws when a command is not about the page of the tab. `also`: what else is not to be. */
export function mustBeOfPage(args: string[], also: ReadonlySet<string> = new Set()): void {
  const [command = "", ...rest] = args;
  if (command.startsWith("-") && !isAboutItself(args)) throw new Error("The command comes first, its options after it");
  if (also.has(command)) throw new Error(`There is no ${command} here`);
  if (NOT_HERE.has(command)) throw new Error(`There is no ${command} here: it is always the page of the tab`);
  if (command === "read" && rest.some(isAddress))
    throw new Error("read has no address here: it is the page of the tab");
  const option = rest.find((word) => NOT_AN_OPTION.test(word));
  if (option !== undefined) throw new Error(`${option} is not for a page in a tab`);
  if (command === "batch")
    for (const one of rest) if (!one.startsWith("-")) mustBeOfPage(one.split(/[\s"']+/).filter(Boolean), also);
}

/**
 * Has agent-browser do something in the page of a tab, wherever that runs. It is to speak to a browser through a port, and
 * what it gets there is one that has this page only: no other tab, no other site's cookies, and nothing at all while the
 * page or a frame in it is at a site that the agent may not use.
 */
export class AgentBrowser {
  readonly #program: AgentBrowserProgram;
  readonly #lines = new Map<string, Line>();
  #server: Server<Line> | undefined;

  constructor(program: AgentBrowserProgram) {
    this.#program = program;
  }

  /** What it says of itself. */
  about(args: string[], ms: number): Promise<string> {
    return this.#run(args, {}, tmpdir(), ms);
  }

  /** `reach`: gets the page of that tab, whose events go to `hear`. One call at a time for each tab. */
  async run(tabId: string, args: string[], { cwd, ms, isFree, reach }: Call): Promise<string> {
    const line = await this.#lineTo(tabId, isFree, reach);
    Object.assign(line, { isOpen: true, isAway: false, isFree });
    try {
      const to = `ws://127.0.0.1:${this.#listen().port}/${line.name}`;
      // Other people of this computer can read what a program was started with, but not its variables.
      const AGENT_BROWSER_CDP_HEADERS = JSON.stringify({ Authorization: `Bearer ${line.key}` });
      return await this.#run([...args, "--session", line.name, "--cdp", to], { AGENT_BROWSER_CDP_HEADERS }, cwd, ms);
    } finally {
      line.isOpen = false;
      if (!line.socket && this.#lines.get(tabId) === line) this.leave(tabId);
    }
  }

  /** In the page of an app that was started with this port. `signal`: gives it up. */
  runInApp(port: number, args: string[], { cwd, ms, signal }: { cwd: string; ms: number; signal: AbortSignal }) {
    return this.#run([...args, "--session", `app-${port}`, "--cdp", String(port)], {}, cwd, ms, signal);
  }

  leave(tabId: string): void {
    const line = this.#lines.get(tabId);
    this.#lines.delete(tabId);
    if (!line) return;
    line.reached.leave();
    line.socket?.close();
    // It goes on in the background, one for each tab.
    void this.#run(["close", "--session", line.name], {}, tmpdir(), CLOSE_MS).catch(() => {});
  }

  stop(): void {
    for (const tabId of [...this.#lines.keys()]) this.leave(tabId);
    void this.#server?.stop(true);
    this.#server = undefined;
  }

  async #lineTo(tabId: string, isFree: Line["isFree"], reach: Call["reach"]): Promise<Line> {
    const there = this.#lines.get(tabId);
    if (there && (await there.reached.isThere())) return there;
    this.leave(tabId);
    let line: Line | undefined;
    const reached = await reach((event) => line && tell(line, event));
    const [name, key] = [`tab-${crypto.randomUUID().slice(0, 8)}`, crypto.randomUUID()];
    line = { tabId, name, key, reached, isFree, isOpen: false, isAway: false };
    this.#lines.set(tabId, line);
    return line;
  }

  #listen(): Server<Line> {
    this.#server ??= Bun.serve<Line>({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (request, server) => {
        const name = new URL(request.url).pathname.slice(1);
        const line = [...this.#lines.values()].find((one) => one.name === name);
        const isIt = line?.isOpen && request.headers.get("authorization") === `Bearer ${line.key}`;
        if (!line || !isIt) return new Response("Forbidden", { status: 403 });
        return server.upgrade(request, { data: line }) ? undefined : new Response("A WebSocket", { status: 426 });
      },
      websocket: {
        idleTimeout: 0,
        maxPayloadLength: 64 * 1024 * 1024,
        open(socket) {
          const { socket: old, reached } = socket.data;
          socket.data.socket = socket;
          if (old) reached.leave();
          old?.close();
        },
        async message(socket, message) {
          const { id, method, params = {}, sessionId } = JSON.parse(String(message)) as Asked;
          const said = await answer(socket.data, method, params, sessionId).then(
            (result) => ({ result }),
            (error: Error) => ({ error: { code: -32000, message: error.message } }),
          );
          socket.send(JSON.stringify({ id, ...said, sessionId }));
        },
        close: (socket) => {
          // With nobody there, a request that it holds back would wait for ever, and a size it has set would stay.
          const line = socket.data;
          if (line.socket !== socket) return;
          delete line.socket;
          // It comes back within a call when an option has changed.
          if (line.isOpen) line.reached.leave();
          else if (this.#lines.get(line.tabId) === line) this.leave(line.tabId);
        },
      },
    });
    return this.#server;
  }

  async #run(args: string[], more: Record<string, string>, cwd: string, ms: number, signal?: AbortSignal) {
    // What the person has set for one of their own would lead it to another browser.
    const usual = Object.entries(process.env).filter(([name]) => !name.startsWith("AGENT_BROWSER_"));
    const env = {
      ...Object.fromEntries(usual),
      ...{ AGENT_BROWSER_NAMESPACE: "veynode", AGENT_BROWSER_SKILLS_DIR: this.#program.skills },
      ...{ AGENT_BROWSER_IDLE_TIMEOUT_MS: String(IDLE_MS), AGENT_BROWSER_MAX_OUTPUT: String(MOST_TEXT), NO_COLOR: "1" },
      ...more,
    };
    const child = Bun.spawn([this.#program.program, ...args], {
      cwd,
      env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      windowsHide: true,
    });
    let isLate = false;
    const late = Promise.withResolvers<[string, string]>();
    const giveUp = () => {
      isLate = true;
      child.kill("SIGKILL");
      late.resolve(["", ""]);
    };
    const timer = setTimeout(giveUp, ms);
    signal?.addEventListener("abort", giveUp, { once: true });
    const texts = Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
    const [out, wrong] = await Promise.race([texts, late.promise]).finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", giveUp);
    });
    if (isLate) throw new Error("No answer in time. It may have been done all the same: look before you do it again");
    const said = [out, wrong]
      .map((text) => text.trim())
      .filter(Boolean)
      .join("\n");
    const text = said.length > MOST_TEXT ? `${beginning(said, MOST_TEXT)}\n(Cut off here)` : said;
    // Not known is no failure: it has said all it had to.
    if ((await codeOf(child)) ?? 0) throw new Error(text || "agent-browser failed and did not say why");
    return text || "Done";
  }
}

/** What happens in the page, as far as it is at a site that the agent may use. */
function tell(line: Line, { method, params, sessionId }: BrowserEvent): void {
  const { frame, documentURL, request, resourceType } = params as {
    frame?: { url: string; parentId?: string };
    documentURL?: string;
    request?: { url: string };
    resourceType?: string;
  };
  if (method === "Page.frameNavigated" && frame && !frame.parentId) line.isAway = !line.isFree(frame.url);
  const goesAway = resourceType === "Document" && request !== undefined && !line.isFree(request.url);
  if (method === "Fetch.requestPaused" && (line.isAway || goesAway) && sessionId !== undefined) {
    void line.reached.send("Fetch.continueRequest", { requestId: params.requestId }, sessionId).catch(() => {});
    return;
  }
  if (line.isAway || (documentURL !== undefined && !line.isFree(documentURL))) return;
  line.socket?.send(JSON.stringify({ method, params, sessionId }));
}

/** Answers as a browser that has nothing but this page. */
async function answer(line: Line, method: string, params: Fields, sessionId?: string): Promise<Fields> {
  const { reached, isOpen } = line;
  // The page waits for these, also when no call runs.
  const isAwaited = /^Fetch\.(continue|fulfill|fail)Request$/.test(method) && !line.isAway;
  if (!isOpen && !isAwaited) throw new Error("Nobody uses the page now");
  if (sessionId !== undefined) return await inPage(line, method, params, sessionId);
  switch (method) {
    case "Browser.getVersion":
      return { protocolVersion: "1.3", product: "Veynode", revision: "", userAgent: "", jsVersion: "" };
    case "Target.getTargets":
      return { targetInfos: [infoOf(reached)] };
    case "Target.getTargetInfo":
      return { targetInfo: infoOf(reached) };
    case "Target.attachToTarget":
      if (params.targetId !== reached.targetId) throw new Error("There is no such page");
      return { sessionId: await reached.attach() };
    case "Target.setDiscoverTargets":
    case "Target.setAutoAttach":
    case "Target.activateTarget":
      return {};
    case "Target.createTarget":
      throw new Error("open_page opens another page");
    default:
      throw new Error(`${method} is not for the page of a tab`);
  }
}

const infoOf = ({ targetId }: Reached) => ({
  ...{ targetId, type: "page", title: "", url: "about:blank" },
  ...{ attached: true, canAccessOpener: false },
});

async function inPage({ reached, isFree }: Line, method: string, params: Fields, sessionId: string): Promise<Fields> {
  const { send } = reached;
  // The browser itself knows it, also while the page is stuck. A script or a link may have led elsewhere in between.
  const { targetInfo } = await send("Target.getTargetInfo", {}, sessionId);
  const { url } = targetInfo as { url: string };
  if (!isFree(url)) throw new Error("The page or this frame is at another site now, which the agent may not use yet");
  switch (method) {
    case "Target.getTargetInfo":
      return { targetInfo: { ...infoOf(reached), url } };
    case "Target.setAutoAttach":
      // A frame would wait for a word that never comes, before the eyes of the person.
      return await send(method, { ...params, waitForDebuggerOnStart: false }, sessionId);
    case "Network.getCookies":
    case "Network.getAllCookies":
    case "Storage.getCookies":
      // Those of this page. The person is signed in elsewhere with the others.
      return await send("Network.getCookies", { urls: [url] }, sessionId);
    case "Network.setCookie":
    case "Network.deleteCookies":
      mustBeCookieOf(url, params);
      break;
    case "Network.setCookies":
    case "Storage.setCookies":
      for (const cookie of params.cookies as Fields[]) mustBeCookieOf(url, cookie);
      return await send("Network.setCookies", { cookies: params.cookies }, sessionId);
    case "Page.navigate":
      if (!isFree(String(params.url))) throw new Error("Give the whole address, with https://, so the person is asked");
      break;
    case "Page.addScriptToEvaluateOnNewDocument": {
      // It stays, and would run in whatever site comes next.
      return await send(method, { ...params, source: scopedToOrigin(url, params.source) }, sessionId);
    }
  }
  if (/^(Browser|Storage|Extensions)\.|^Network\.clearBrowser|^Target\.(create|close|attach|expose)/.test(method))
    throw new Error(`${method} is not for the page of a tab`);
  return await send(method, params, sessionId);
}

function mustBeCookieOf(page: string, { url, domain }: Fields): void {
  const { hostname } = new URL(page);
  const isIt = (host: string) => hostname === host || hostname.endsWith(`.${host}`);
  if (typeof url === "string" && new URL(url).hostname !== hostname) throw new Error("A cookie of another site");
  if (typeof domain === "string" && !isIt(domain.replace(/^\./, ""))) throw new Error("A cookie of another site");
}

/** Confines a document init script to the current page's origin, rejecting opaque origins and syntax breakouts. */
function scopedToOrigin(url: string, source: unknown): string {
  if (typeof source !== "string") throw new Error("Init script source must be a string");
  const { origin } = new URL(url);
  if (origin === "null") throw new Error("Init scripts are not allowed on pages without an origin");
  // Parse as a standalone script so unbalanced braces or comments cannot break out of the origin guard.
  try {
    void new Script(source);
  } catch {
    throw new Error("Init script is not valid JavaScript");
  }
  return `if (globalThis.location?.origin === ${JSON.stringify(origin)}) (function () {\n${source}\n}).call(globalThis);`;
}
