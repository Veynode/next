import {
  type AgentInfo,
  GATEWAY_BEFORE,
  type Bench,
  InvalidRequest,
  engineOf,
  isLocalAddress,
  leaveOutIcons,
  LOCKED,
  type Method,
  type NodeMessage,
  type Notice,
  packFrame,
  type Params,
  parseRequest,
  OLDEST_PROTOCOL,
  PROTOCOL_VERSION,
  readFrame,
  type Results,
  type SyncSince,
  sandboxResponse,
  sandboxUrl,
  tabOf,
  isOnScreen,
  tabOfTakeover,
  type ToldIcons,
  serverKey,
  serverOfKey,
  type SignInPage,
} from "@veynode/protocol";
import { AccountClient, type Stream } from "@veynode/link";

import { Awake, type Hold } from "./acp/awake";
import { configured, type Draft, Drafts } from "./acp/drafts";
import type { AgentKeeper } from "./acp/agent-keeper";
import { agentsEnded } from "./acp/ending";
import { Following } from "./acp/following";
import { History } from "./acp/history";
import { IdleAgents } from "./acp/idle-agents";
import type { KnownAgents } from "./acp/known-agents";
import { LiveLog } from "./acp/live-log";
import { callOf } from "./acp/outline";
import { IN_TERMINAL, UNSEEN } from "./acp/own-sign-in";
import { logAfter, logBefore, logFrom, pick } from "./acp/parts";
import { toldState } from "./acp/session-state";
import { partOf, pictureIn, withoutPictures } from "./acp/pictures";
import { lastMessage } from "./acp/last-words";
import { RunningBoard } from "./acp/running";
import { isNothing, Scheduled } from "./acp/scheduled";
import { Syncing } from "./acp/syncing";
import { Sessions } from "./acp/sessions";
import { InstalledApps } from "./bench/apps";
import type { Desktop } from "./bench/desktop";
import { hasDesktop } from "./bench/displays";
import { news } from "./bench/news";
import type { Watching } from "./bench/terminal";
import type { TerminalClient } from "./bench/terminal-client";
import type { WebPages } from "./bench/web/pages";
import { createFolder, listFolders } from "./folders";
import { Computer } from "./mcp/computer";
import { type AccessHolder, diskAccess, openPermission, type PermissionHolder } from "./mcp/computer-permissions";
import type { McpConfigStore } from "./mcp/config";
import { McpEntry } from "./mcp/entry";
import { ForOthers } from "./mcp/for-others";
import { Marketplace } from "./mcp/marketplace";
import { Screens } from "./mcp/screens";
import { ServersForOthers } from "./mcp/servers-for-others";
import { FrontWindow } from "./mcp/front-window";
import { McpServers, type OwnPrograms } from "./mcp/servers";
import { SignInTabs } from "./mcp/sign-in-tabs";
import { isWindows, responsibleProgram, toAllow } from "./programs";
import { Devices, type DevicesOptions, thisComputer } from "./server/devices";
import { Notices } from "./server/notices";
import { type NoticeProgram, SystemNotices } from "./server/system-notices";
import { isPushService, MOST_PUSHED, pushTo } from "./server/push";
import { Others } from "./server/others";
import { RelayLine } from "./server/relay-line";
import { type Updater, Updates } from "./server/updates";
import { webApp } from "./server/web";
import type { AccountStore } from "./store/account-store";
import type { ConfigStore } from "./store/config";
import type { FolderIconStore } from "./store/folder-icons";
import { answerTo, keySaid, linkHeaders } from "./store/link-key";
import type { PushBrowser, PushStore } from "./store/push-store";
import type { ScheduledStore } from "./store/scheduled-store";
import type { SessionStore } from "./store/session-store";

/** What one browser has open, the terminals by channel, and the session it is about to start. */
type Browser = {
  /** Since when. */
  open: Map<string, number>;
  /** Of those, whose log it does without: see `session/pause`. */
  paused: Set<string>;
  channels: Map<number, Watching>;
  draft?: Draft;
  /** What it looks for in the chats. */
  search?: AbortController | undefined;
  /** The same in one chat, by its id: a side chat may be searched beside its own. */
  finds?: Map<string, AbortController>;
  /** It is not on this computer, but on another one, whose node serves the sandbox to it at this port. 0: none does. */
  remote?: { port: number; device: string };
  /** The icons it was told, on another computer. */
  icons?: ToldIcons | undefined;
  /** The window of another computer wants to hear of the chats on this connection: see `notices/set`. */
  notices?: { done: boolean } | undefined;
  /** See `notices/attend`. */
  attendedAt?: number | undefined;
};
/** A browser's socket here, or its stream from another computer. */
type Socket = {
  data: Browser;
  /** `packs`: as with a `Stream`. On this computer nothing is packed. */
  send(message: string | Uint8Array, packs?: boolean): unknown;
  close(code?: number, reason?: string): void;
  /** Sends something long, which the rest may overtake. Not needed on this computer. */
  aside?: (message: string) => void;
};
/**
 * `to`: the computer a browser here wants to see. What it says then goes there as it is. `isLocked`: it did not say the
 * key.
 */
type Local = Browser & { to?: string; stream?: Stream | undefined; isLocked: boolean };

/** A prompt may have pictures and files in it: 40 MB as the composer counts, and a third more on the way. */
const MAX_MESSAGE_BYTES = 64 * 1024 * 1024;
const SYSTEM = isWindows ? "windows" : process.platform === "darwin" ? "mac" : "linux";

const DAY_MS = 86_400_000;
/** How long ago a session of an agent may have been used to be among the chats. */
const SYNCED_MS: Record<SyncSince, number> = { week: 7 * DAY_MS, month: 30 * DAY_MS, all: Infinity };

export type ServerOptions = {
  port: number;
  /** The pages that may connect. Whoever connects can run programs here, so there is no "any". */
  origins: string[];
  /** What a page has to know besides: see store/link-key.ts. Empty in development, when it need not. */
  key: string;
  /** The person has told it to end, in a way that is no signal: see main/background.ts. `goesOn`: see `stop`. */
  readonly onStop?: (goesOn: boolean) => void;
  /** The folder with the web app. In development it comes from Vite. */
  client?: string | undefined;
  agents: KnownAgents;
  store: SessionStore;
  folderIcons: FolderIconStore;
  pushes: PushStore;
  /** Only a Mac has it. */
  noticeProgram?: NoticeProgram | undefined;
  scheduled: ScheduledStore;
  mcpServers: McpConfigStore;
  ownPrograms: OwnPrograms;
  terminals: TerminalClient;
  /** Undefined: the agents end with this node. */
  keeper?: AgentKeeper | undefined;
  desktop: Desktop;
  /** The program that knows the apps of a Mac and hears its Command keys. */
  macApps?: string | undefined;
  /** The program that hears the keys which send a window to a chat. */
  windowKeys?: string | undefined;
  /** How agent-desktop is started, where it can take pictures of windows. */
  hands?: string[] | undefined;
  /** The web pages in the tabs, and the window of `vn desktop` with this address in it. */
  web: WebPages;
  /** The program agent-desktop, by which agents use the apps of this computer. */
  agentDesktop?: string | undefined;
  /** What macOS gives its permissions to, and starts that one. */
  holder?: PermissionHolder | undefined;
  /** The one it gives all others to, for the node, the agents and the terminals. */
  access?: AccessHolder | undefined;
  /** Holds off this computer's sleep, when `config.preventSleep` says so. Undefined: nothing here can. */
  holdOffSleep?: Hold | undefined;
  account: AccountStore;
  /** The address of the gateway for whoever names none. */
  gateway: string;
  /** The folders whose sessions are no chats of the person's. Without it those for what is there for a while only. */
  passing?: string[] | undefined;
  config: ConfigStore;
  /** Where the other computers in the local network connect. */
  peers: Pick<DevicesOptions, "port" | "addresses">;
  /** Undefined in development: there is nothing to put another version in the place of. */
  updater?: Updater | undefined;
};

/**
 * Which account a computer is signed in to is decided there, and a page of another device has the account by itself. And
 * a sign-in to an MCP server comes back to an address that only a browser on this computer reaches. The window opens on
 * the screen here.
 */
const ONLY_HERE = /^(account|window)\/|^server\/sign_in$/;

/** This often the gateway hears that this computer is there. It connects none that did not say so for a day. */
const CONFIRM_MS = 12 * 3600_000;

/** No update by itself this shortly before a prompt that the person chose a time for. */
const DUE_MS = 15 * 60_000;

/** What comes just before or after the answer to one of these belongs to it. */
const IN_ORDER = /^session\/(open|later|picture)$/;
const LONG = 32 * 1024;
/** So much of what came of a scheduled task its page shows. The chat has all of it. */
const MOST_READ = 50_000;

/** Each MCP server's Apps run on a host name of their own, which leads to this computer: so their origin is not Veynode's. */
const APP_HOST = /^app-[0-9a-f]{16}\.localhost$/;
const appHost = (server: string) =>
  `app-${new Bun.CryptoHasher("sha256").update(server).digest("hex").slice(0, 16)}.localhost`;

/**
 * Serves this computer to the browsers on it, on the loopback address only. Those on the person's other devices come by
 * another way: see server/devices.ts.
 */
export function serve(options: ServerOptions) {
  const {
    port,
    origins,
    key,
    client,
    onStop,
    agents,
    store,
    folderIcons,
    pushes,
    mcpServers,
    ownPrograms,
    desktop,
    config,
  } = options;
  const sockets = new Set<Socket>();
  const send = (socket: Socket, message: NodeMessage) => void socket.send(JSON.stringify(message));
  const toAll = (message: NodeMessage) => sockets.forEach((socket) => send(socket, message));
  const isOpen = (sessionId: string) => (socket: Socket) => socket.data.open.has(sessionId);
  /** Whoever wants its log now: see `session/pause`. */
  const follows =
    (sessionId: string) =>
    ({ data }: Socket) =>
      data.open.has(sessionId) && !data.paused.has(sessionId);
  const toOpen = (sessionId: string, message: NodeMessage) =>
    [...sockets].filter(isOpen(sessionId)).forEach((socket) => send(socket, message));

  const benchFor = ({ data: { icons } }: Socket, bench: Bench) => (icons ? leaveOutIcons(bench, icons) : bench);

  const servers = new McpServers(mcpServers, config, ownPrograms);
  const marketplace = new Marketplace();
  servers.onChange(() => toAll({ event: "servers", servers: servers.list() }));

  agents.onChange(() => toAll({ event: "agents", agents: agents.installed(), removedAgents: agents.removed() }));

  /** Why agents have to leave the screens alone now. `acts`: one that wants to do more than look. */
  const held = (acts: boolean) => {
    if (desktop.isControlled || sessions.list().some(({ takeover }) => takeover && isOnScreen(takeover)))
      return "The person has taken over the screen";
    // Else an agent could press the answer itself.
    if (acts && sessions.isAsking((id) => [...sockets].some(isOpen(id))))
      return "A question in Veynode waits for the person's answer";
    return undefined;
  };
  const onAllowed = (sessionId: string) => sessions.find(sessionId)?.tellAllowed();
  const computer = new Computer({
    program: options.agentDesktop,
    holder: options.holder?.program,
    isOn: () => config.get().computerUse,
    held,
    kept: {
      isVeynode: (url) => isVeynode(url),
      closed: () => config.get().web.closedToAgents,
      windowPid: () => options.web.windowPid,
    },
    onChange: (using) => toAll({ event: "computer_use", using }),
    onPlace: () => desktop.follow(),
    onAllowed,
  });
  desktop.agentsDisplay = () => computer.display();
  const entry = new McpEntry();
  const awake = new Awake(
    options.holdOffSleep ?? (() => () => {}),
    () => config.get().preventSleep,
    () => pushes.all().length > 0,
  );
  const forOthers = new ForOthers<Socket>({
    computer,
    onStopped: (socket, sessionId) => send(socket, { event: "computer_use_stopped", sessionId }),
    onWork: (sessionId, atWork) => awake.set(sessionId, atWork),
  });
  const serversForOthers = new ServersForOthers<Socket>(servers, (sessionId, atWork) =>
    // Beside what it does there with the screen.
    awake.set(`server ${sessionId}`, atWork),
  );
  const name = () => config.get().name ?? thisComputer();
  const others = new Others({
    computers: () => devices.list(),
    open: (id) => devices.open(id, server.port!),
    onStopped: (sessionId) => {
      screens.stop(sessionId);
      // It may be gone meanwhile.
      void cancel(sessionId).catch(() => {});
    },
  });
  const othersNow = () => others.all(name());
  const apps = new InstalledApps(options.macApps);
  const screens = new Screens({
    own: computer,
    apps: () => apps.known,
    name,
    others: othersNow,
    held,
    browser: options.web.agentBrowser,
    onAllowed,
  });
  const account = new AccountClient({
    kind: "computer",
    gateway: options.gateway,
    name,
    store: {
      now: () => options.account.now(),
      set: (signedIn) => {
        try {
          options.account.set(signedIn);
        } finally {
          // Also when it cannot be written: whoever was removed goes now.
          line.keep(options.account.now());
          pushes.keep(mayHear);
          void devices.changed();
        }
      },
    },
  });
  /** A device that was removed from the account hears nothing more. */
  const mayHear = ({ device }: PushBrowser) => device === undefined || options.account.has(device);
  /** Without a way to the gateway it is done when the line is back. */
  const confirm = () => void account.read().catch(() => {});

  // Before anything of the data is read or written: when another Veynode runs on it, this throws.
  const server = Bun.serve<Local>({
    hostname: "127.0.0.1",
    port,
    fetch(request, bun) {
      const url = new URL(request.url);
      const sandbox = APP_HOST.test(url.hostname) && sandboxResponse(url, origins);
      if (sandbox) return sandbox;
      if (url.pathname === McpEntry.PATH) {
        // A tool may work for long.
        bun.timeout(request, 0);
        return entry.answer(request);
      }
      if (url.pathname === McpServers.SIGNED_IN && request.method === "GET") return servers.signedIn(url.searchParams);
      if (url.pathname !== "/link") {
        // Only by our own names: an App's leads here too, and any web page can have one that does.
        if (client !== undefined && origins.includes(url.origin)) return webApp(client, url.pathname);
        return new Response("Not found", { status: 404 });
      }
      // Any web page can open a socket to this computer. The browser says which one it is, truthfully.
      if (!origins.includes(request.headers.get("origin") ?? "")) return new Response("Forbidden", { status: 403 });
      const to = url.searchParams.get("computer");
      const isLocked = key !== "" && keySaid(request, url) !== key;
      // `vn restart`, and `vn stop` on Windows, where a program can only be killed and not told to end.
      if (request.method === "POST") {
        if (isLocked || key === "" || !onStop) return new Response("Forbidden", { status: 403 });
        setTimeout(() => onStop(url.searchParams.has("again")));
        return new Response(null, { status: 204 });
      }
      const data: Local = { open: new Map(), paused: new Set(), channels: new Map(), isLocked };
      if (to !== null) data.to = to;
      if (bun.upgrade(request, { data, headers: linkHeaders(request) })) return undefined;
      // It is a WebSocket. Only `runningNode` asks like this.
      return new Response(answerTo(key, url.searchParams.get("nonce") ?? ""), { status: 426 });
    },
    websocket: {
      // Nothing is packed here (`perMessageDeflate`): it does not leave the computer, and Safari ends the connection
      // after a short message that Bun has packed.
      maxPayloadLength: MAX_MESSAGE_BYTES,
      // An answer that is left out would be waited for without end: rather end the connection.
      backpressureLimit: 4 * MAX_MESSAGE_BYTES,
      closeOnBackpressureLimit: true,
      open(socket) {
        const { data } = socket;
        // Not refused before: a browser does not tell its page why there is no connection.
        if (data.isLocked) return socket.close(LOCKED, "Wrong key");
        if (data.to === undefined)
          return void devices.listed.then(() => socket.readyState === WebSocket.OPEN && begin(socket));
        const stream = devices.open(data.to, server.port!);
        data.stream = stream;
        stream.onMessage = (message) => void socket.send(message);
        // The page tries again by itself.
        stream.onClose = () => socket.close(1013, "That computer is not connected");
      },
      message(socket, message) {
        const { to, stream, isLocked } = socket.data;
        // It may have said something before it was closed.
        if (isLocked) return;
        if (to === undefined) return hear(socket, message);
        stream?.send(message);
      },
      close(socket) {
        const { to, stream } = socket.data;
        if (to === undefined) return end(socket);
        stream?.close();
      },
    },
  });

  /**
   * On whatever name of this computer: an App's leads to a port of these too. The gateway has the app as well, and that
   * of the account may be another one than the usual one.
   */
  const isVeynode = (url: string) => {
    const { port, host } = new URL(url);
    const gateway = options.account.now()?.gateway ?? options.gateway;
    return [`http://localhost:${server.port}`, ...origins, options.gateway, gateway, GATEWAY_BEFORE].some((own) =>
      isLocalAddress(own) ? new URL(own).port === port : URL.canParse(own) && new URL(own).host === host,
    );
  };

  const live = new LiveLog(
    (sessionId, entries) => {
      const there = [...sockets].filter(follows(sessionId));
      if (there.length === 0) return;
      const told = withoutPictures(entries, sessions.get(sessionId));
      for (const socket of there) send(socket, { event: "log", sessionId, entries: told });
    },
    (sessionId) => sessions.find(sessionId)?.written,
  );
  const systemNotices = new SystemNotices(options.noticeProgram, (notice) => options.web.notify(notice));
  // Before the sessions: they may say something as soon as they are read.
  const notices = new Notices({
    pages: () => [...sockets].map(({ data }) => data),
    find: (sessionId) => sessions.find(sessionId)?.session,
    isNothing: ({ id, run }) => {
      const session = sessions.withAgent(id);
      if (session.isForAgent) return true;
      if (run && isNothing(lastMessage(session.events, MOST_READ))) return true;
      const { events } = session;
      const last = events.last(["prompt", "turn_end", "error"]);
      const end = last === undefined ? undefined : events.at(last);
      return end?.type === "turn_end" && end.stopReason === "cancelled";
    },
    tell: sendNotice,
    mark: (sessionId, unseen) => sessions.withAgent(sessionId).setUnseen(unseen),
  });
  function sendNotice(notice: Notice, isDone: boolean): void {
    for (const socket of sockets) {
      const { notices: wants } = socket.data;
      if (wants && (wants.done || !isDone)) send(socket, { event: "notice", notice });
    }
    const { window } = pushes;
    if (window && (window.done || !isDone))
      systemNotices.show(notice).catch((error: Error) => console.error(`No notification: ${error.message}`));
    const text = JSON.stringify(notice);
    if (Buffer.byteLength(text) > MOST_PUSHED) return;
    for (const browser of pushes.all())
      if (mayHear(browser) && (browser.done || !isDone))
        void pushTo(pushes, browser, text, notice.task ?? notice.sessionId);
  }

  const scheduled = new Scheduled({
    store: options.scheduled,
    begin: (task) => sessions.beginRun(task),
    outcomeOf: (id) => (sessions.find(id) ? sessions.withAgent(id).outcome(MOST_READ) : null),
    isAtWork: (id) => sessions.find(id) !== undefined && sessions.withAgent(id).isAtWork,
    drop: (id) => sessions.dropRun(id),
    // No chat says it: there is none.
    onFailed: ({ id, name }, why) => sendNotice({ sessionId: "", title: name, body: why, task: id }, true),
    onChange: () => toAll({ event: "scheduled", scheduled: scheduled.told() }),
  });

  const running = new RunningBoard(
    { all: () => sessions.list().map(({ id }) => sessions.get(id)), find: (id) => sessions.find(id) },
    (now) => toAll({ event: "running", running: now }),
  );
  /** Not before a page is there: the sessions may say something while they are read. Those of Global are in `global`. */
  const lookAtRunning = (sessionId: string) => {
    if (sockets.size > 0 && sessionId !== sessions.global.session.id) running.look(sessionId);
  };

  const sessions = new Sessions(
    {
      agents,
      ...{
        store,
        servers,
        config,
        terminals: options.terminals,
        keeper: options.keeper,
        screens,
        others: othersNow,
        entry,
        awake,
        ...{ idle: new IdleAgents(), scheduled },
      },
      ...{ web: options.web, isVeynode },
      secrets: () => [
        ...options.mcpServers.secrets,
        ...options.account.secrets,
        ...options.pushes.secrets,
        ...agents.secrets,
        ...(options.key ? [options.key] : []),
      ],
      storeApps: async () => (await marketplace.apps()).filter(({ systems }) => !systems || systems.includes(SYSTEM)),
      appear: (sessionId, appearance) => {
        toOpen(sessionId, { event: "appearance", appearance });
        return [...sockets].filter(isOpen(sessionId)).length;
      },
      isTaken: (tabId) => sessions.list().some(({ takeover }) => takeover && tabOfTakeover(takeover) === tabId),
    },
    {
      onSession: (session) => {
        live.flush(session.id);
        toAll({ event: "session", session });
        // With its first prompt it is a chat.
        lookAtRunning(session.id);
        // It may change the session once more.
        notices.hear(session);
      },
      onState: (sessionId, state) => {
        live.flush(sessionId);
        const { bench } = state;
        const told = toldState(state);
        for (const socket of [...sockets].filter(isOpen(sessionId))) {
          const now = bench ? { ...told, bench: benchFor(socket, bench) } : told;
          send(socket, { event: "state", sessionId, state: now });
        }
        if (bench || state.tasks) lookAtRunning(sessionId);
        // Every page shows them.
        if (bench && sessionId === sessions.global.session.id)
          for (const socket of sockets) send(socket, { event: "global", bench: benchFor(socket, bench) });
      },
      onEvent: (sessionId, event) => [...sockets].some(follows(sessionId)) && live.add(sessionId, event),
      onCut: (sessionId, seq) => {
        live.forget(sessionId);
        for (const socket of [...sockets].filter(isOpen(sessionId))) send(socket, { event: "log_cut", sessionId, seq });
      },
      onRemoved: (sessionId) => {
        live.forget(sessionId);
        notices.forget(sessionId);
        running.forget(sessionId);
        toAll({ event: "session_removed", sessionId });
      },
    },
  );

  sessions.adoptRuns((task) => scheduled.find(task) !== undefined);
  scheduled.start();

  const drafts = new Drafts(sessions);
  const history = new History(agents);
  const following = new Following(history, () => {
    const looks = [...sockets].flatMap(({ data }) => [...data.open.keys()].filter((id) => !data.paused.has(id)));
    return sessions.toFollow(new Set(looks));
  });

  const syncing = new Syncing({
    ...{ history, sessions },
    agents: () => agents.programs(),
    isWanted: () => sockets.size > 0 && config.get().syncChats,
    since: () => Date.now() - SYNCED_MS[config.get().syncSince],
    passing: options.passing,
  });

  const devices = new Devices({
    ...options.peers,
    store: options.account,
    devices: () => account.devices(),
    name,
    serve: serveRemote,
    onChange: () => {
      const told: NodeMessage = { event: "computers", computers: devices.list(), here: devices.here };
      for (const socket of sockets) if (!socket.data.remote) send(socket, told);
      toolsMayChange();
    },
    onOff: confirm,
  });
  /** Agents have tools for the apps of this computer where they may use it, and can name another one where there is one. */
  const toolsNow = () => `${computer.isOffered} ${devices.list().length > 0}`;
  let toolsWere = toolsNow();
  function toolsMayChange(): void {
    const now = toolsNow();
    if (now === toolsWere) return;
    toolsWere = now;
    sessions.serversChanged();
  }

  const line = new RelayLine({
    onCall: (socket) => devices.take(socket),
    onDirectory: (directory) => {
      const heard = account.hear(directory).then(() => {
        const me = options.account.now()?.identity.publicKey;
        // Signed out from another device, or the gateway has lost it.
        if (me !== undefined && !options.account.has(me)) confirm();
      });
      heard.catch((error: unknown) => console.warn("The devices of the account cannot be kept:", error));
    },
    confirm,
    onUp: (isUp) => void devices.told(isUp),
  });
  line.keep(options.account.now());
  confirm();
  const confirming = setInterval(confirm, CONFIRM_MS);

  const pages = options.web;
  const signInTabs = new SignInTabs(servers, sessions.global.bench, {
    hasBrowser: () => engineOf(pages.engines, config.get().web) !== undefined,
    onDropped: (tabId) => pages.gone(tabId),
  });
  pages.begin(
    () => config.get().web,
    () => toAll({ event: "web_engines", webEngines: pages.engines }),
    (tabId) => sessions.hasWebTab(tabId),
    (tabId) => signInTabs.isGoing(tabId),
  );

  const shots = new FrontWindow({
    program: options.windowKeys,
    hands: options.hands,
    windowPid: () => pages.windowPid,
    say: (said) => pages.tellWindow(said, "command" in said && said.command === "shot"),
  });
  const watchKeys = () => shots.watch(pages.hasWindow && config.get().windowShots);
  pages.onWindow = watchKeys;

  const updates =
    options.updater &&
    new Updates({
      updater: options.updater,
      isAutomatic: () => config.get().autoUpdate,
      interrupted: () => sessions.brokenOff().map(({ id, title }) => ({ sessionId: id, title: title || "New chat" })),
      // The window would close, and come back over what the person does.
      isInUse: () =>
        sessions.isAtWork ||
        pages.hasWindow ||
        desktop.isControlled ||
        computer.using !== null ||
        agents.isAtWork ||
        pages.isInstalling ||
        signInTabs.isGoing() ||
        sessions.isDueWithin(DUE_MS) ||
        scheduled.isDueWithin(DUE_MS) ||
        serversForOthers.isAtWork,
      endsToo: options.updater.endsAll ? async () => sessions.withTerminals(await options.terminals.busy()) : undefined,
      tell: (update) => toAll({ event: "update", update }),
    });
  const updating = () => {
    if (!updates) throw new Error("This Veynode was not installed, but runs from its source");
    return updates;
  };

  let called = name();
  for (const agent of agents.programs()) agent.share?.(() => config.get().syncChats);
  let { git, syncChats, syncSince } = config.get();
  config.onChange(() => {
    if (git && !config.get().git) {
      sessions.dropTab("git");
      servers.endOwn("git");
    }
    if (syncChats && !config.get().syncChats) sessions.dropSynced();
    // Those that run have their sessions for themselves, or not.
    if (syncChats !== config.get().syncChats) sessions.sharingChanged();
    if (syncSince !== config.get().syncSince) syncing.again();
    ({ git, syncChats, syncSince } = config.get());
    awake.settle();
    watchKeys();
    toAll({ event: "config", config: config.get() });
    void pages.configChanged();
    // The other devices hear it from the gateway.
    if (name() !== called) confirm();
    called = name();
    toolsMayChange();
  });

  const cancel = async (sessionId: string) => await sessions.withAgent(sessionId).cancel("stop");

  let listing: Promise<AgentInfo[]> | undefined;
  /** One changed: who asks from now on is not to hear what was so before. */
  const changesAgent = async <T>(doing: Promise<T>): Promise<T> => await doing.finally(() => (listing = undefined));
  const done = async (doing: Promise<void>) => {
    await doing;
    return null;
  };

  /** What this computer answers, by request. A request without a row, or with another one's answer, is a type error. */
  const answers: { [M in Method]: (params: Params<M>, socket: Socket) => Results[M] | Promise<Results[M]> } = {
    "agent/list": async ({ quick }) => {
      if (quick) return await agents.list(true);
      // Whoever asks meanwhile gets the same answer.
      if (listing) return await listing;
      const now = agents.list().finally(() => {
        if (listing === now) listing = undefined;
      });
      listing = now;
      return await now;
    },
    "agent/store": () => agents.store(),
    "agent/size": ({ id }) => agents.size(id),
    "agent/install": async ({ id, inTerminal }) => {
      const line = agents.find(id)?.install;
      if (inTerminal && line !== undefined) return sessions.install(id, line);
      await changesAgent(agents.install(id));
      return null;
    },
    "agent/update": async ({ id }) => {
      await changesAgent(sessions.update(id));
      return null;
    },
    "agent/add": async (params) => {
      await changesAgent(agents.add(params));
      return null;
    },
    "agent/remove": ({ id }) => {
      agents.remove(id);
      listing = undefined;
      return null;
    },
    "agent/sign_ins": ({ id }) => agents.signIns(id),
    "agent/sign_in": async ({ id, way, keys, attempt = "", goesOn }, socket) => {
      const isAway = socket.data.remote !== undefined;
      const onPage = (page: SignInPage) => send(socket, { event: "agent_sign_in", agent: id, ...page });
      if (goesOn) {
        await changesAgent(agents.going.join(id, attempt, onPage));
        return null;
      }
      const isAdded = agents.find(id)?.isAdded;
      if (way === undefined || (way === IN_TERMINAL && !isAdded)) {
        agents.going.stop(id);
        return sessions.signInWithItself(id, isAway);
      }
      if (way === UNSEEN && !isAdded) {
        await changesAgent(sessions.signInUnseen(id, isAway, attempt, onPage));
        return null;
      }
      const line = await changesAgent(agents.signIn(id, way, onPage, keys, attempt));
      return line === null ? null : sessions.signIn(id, line);
    },
    "agent/sign_in_code": ({ id, code }) => {
      agents.going.give(id, code);
      return null;
    },
    "agent/sign_in_stop": ({ id }) => {
      agents.going.stop(id);
      return null;
    },
    "session/create": (params, { data }) => {
      const session =
        drafts.take(params) ??
        sessions.create(params.agent, params.cwd, Object.entries(params.config), { folders: params.folders });
      sessions.dropDraft(data.draft?.id);
      data.draft = { id: session.id, params };
      return session;
    },
    "session/open": async (params, { data }) => {
      const unread = sessions.unread(params.sessionId);
      if (unread) await following.fill(unread);
      const session = sessions.get(params.sessionId);
      // This page gets it with the answer, the others before.
      live.flush(params.sessionId);
      if (!data.open.has(params.sessionId)) data.open.set(params.sessionId, Date.now());
      data.paused.delete(params.sessionId);
      notices.look();
      const { events, earlier } = logAfter(session.written, params);
      const state = { ...toldState(session.state), allowed: session.allowed };
      return { state, events: withoutPictures(events, session), earlier };
    },
    "session/earlier": (params) => {
      const session = sessions.get(params.sessionId);
      const { events, earlier } = logBefore(session.written, params.before);
      return { events: withoutPictures(events, session), earlier };
    },
    "session/later": ({ sessionId, from }) => {
      // It is up to date with this answer: what it has in it does not come once more.
      live.flush(sessionId);
      const session = sessions.get(sessionId);
      const { events, later } = logFrom(session.written, from);
      return { events: withoutPictures(events, session), later };
    },
    "session/pick": (params) => {
      const session = sessions.get(params.sessionId);
      return withoutPictures(pick(session.events, params), session);
    },
    "session/picture": async ({ sessionId, name, channel, ...which }, socket) => {
      const { events, state } = sessions.get(sessionId);
      const { part, ...picture } = await partOf(
        pictureIn(events, [...state.queue, ...(state.later ?? [])], name),
        which,
      );
      socket.send(packFrame(channel, part));
      return picture;
    },
    "session/search": (params, { data }) => {
      data.search?.abort();
      data.search = new AbortController();
      return sessions.search(params, data.search.signal);
    },
    "session/find": async (params, { data }) => {
      const finds = (data.finds ??= new Map());
      const find = new AbortController();
      finds.get(params.sessionId)?.abort();
      finds.set(params.sessionId, find);
      try {
        return await sessions.withAgent(params.sessionId).findSaid(params, find.signal);
      } finally {
        if (finds.get(params.sessionId) === find) finds.delete(params.sessionId);
      }
    },
    "session/call": (params) => {
      const session = sessions.get(params.sessionId);
      return withoutPictures(callOf(session.events, params.toolCallId), session);
    },
    "session/leave": (params, { data }) => {
      notices.leave(data, params.sessionId);
      data.open.delete(params.sessionId);
      data.paused.delete(params.sessionId);
      notices.look();
      return null;
    },
    "session/pause": ({ sessionId }, { data }) => {
      if (data.open.has(sessionId)) data.paused.add(sessionId);
      return null;
    },
    "session/prompt": ({ sessionId, prompt, id, first }, { data }) => {
      const session = sessions.withAgent(sessionId);
      if (first && !session.hasHeard(id) && !drafts.claim(sessionId, data.draft?.id))
        throw new Error("This chat was begun from somewhere else");
      session.adopt();
      session.prompt(prompt, id);
      return null;
    },
    "session/send_later": ({ sessionId, prompt, id, at }) => {
      const session = sessions.withAgent(sessionId);
      session.adopt();
      session.promptLater(prompt, id, at);
      return null;
    },
    "session/unqueue": (params) => sessions.withAgent(params.sessionId).unqueue(params.promptId, params.again),
    "session/sent": ({ sessionId, seq }) => sessions.withAgent(sessionId).sent(seq),
    "session/edit": ({ sessionId, seq, prompt, id }) => {
      const session = sessions.withAgent(sessionId);
      session.adopt();
      session.edit(seq, prompt, id);
      return null;
    },
    "session/branch": ({ sessionId, seq }) => sessions.branch(sessionId, seq),
    "session/cancel": async ({ sessionId, stay }) => {
      await sessions.withAgent(sessionId).cancel(stay ? "stop" : "send");
      return null;
    },
    "session/shell": async ({ sessionId, command }) => {
      const session = sessions.withAgent(sessionId);
      session.adopt();
      await session.runShell(command);
      return null;
    },
    "session/prompts": ({ sessionId }) => sessions.promptsFor(sessionId),
    "session/retry": async (params) => {
      await sessions.withAgent(params.sessionId).retry();
      return null;
    },
    "session/go_on": (params) => {
      sessions.withAgent(params.sessionId).goOnAfterLimit(params.on);
      return null;
    },
    "session/stop_task": async (params) => {
      await sessions.withAgent(params.sessionId).stopTask(params.taskId);
      return null;
    },
    "session/goal": async (params) => {
      await sessions.withAgent(params.sessionId).controlGoal(params.action);
      return null;
    },
    "session/folders": (params) => {
      sessions.setFolders(params.sessionId, params.folders);
      return null;
    },
    "session/see_tasks": async (params) => {
      sessions.withAgent(params.sessionId).seeTasks();
      return null;
    },
    "session/answer": (params) => {
      sessions.get(params.sessionId).answer(params.requestId, params.answer);
      return null;
    },
    "session/disallow": ({ sessionId, id }) => {
      sessions.get(sessionId).disallow(id);
      return null;
    },
    "session/run": ({ sessionId, requestId }) => {
      sessions.withAgent(sessionId).runCommand(requestId);
      return null;
    },
    "session/secret": async ({ sessionId, requestId, secret }) => {
      await sessions.withAgent(sessionId).giveSecret(requestId, secret);
      return null;
    },
    "session/configure": async (params, { data }) => {
      await sessions.withAgent(params.sessionId).configure(params.configId, params.value);
      if (data.draft?.id === params.sessionId) data.draft = configured(data.draft, params);
      return null;
    },
    "session/agent": (params) => {
      sessions.changeAgent(params.sessionId, params.agent);
      return null;
    },
    "session/rename": (params) => {
      sessions.get(params.sessionId).rename(params.title);
      return null;
    },
    "session/suggest_title": async (params) => {
      return await sessions.withAgent(params.sessionId).suggestTitle();
    },
    "session/archive": (params) => {
      sessions.archive(params.sessionId, params.archived);
      return null;
    },
    "session/pin": (params) => {
      sessions.get(params.sessionId).pin(params.pinned);
      return null;
    },
    "session/icon": (params) => {
      sessions.get(params.sessionId).setIcon(params.icon);
      return null;
    },
    "session/context": async (params) => {
      // Awaited here: Bun takes one that fails at once for an error nobody handles.
      return await sessions.withAgent(params.sessionId).context();
    },
    "session/quota": async (params) => {
      return await sessions.withAgent(params.sessionId).quota(params.wake);
    },
    "session/remove": (params) => {
      sessions.remove(params.sessionId);
      return null;
    },
    "history/list": async (params) => {
      const { agent, query, limit } = params;
      return await history.list(agent, query, limit, (id) => sessions.of(agent, id) !== undefined);
    },
    "history/import": async (params) => {
      const { agent, id } = params;
      return sessions.of(agent, id) ?? sessions.add(agent, await history.read(agent, id));
    },
    "bench/open": (params, { data }) => sessions.openTab(params, data.remote !== undefined),
    "bench/close": (params) => {
      sessions.get(params.sessionId).bench.close(params.tabIds);
      return null;
    },
    "bench/move": (params) => {
      sessions.get(params.sessionId).bench.move(params.tabId, params.to);
      return null;
    },
    "bench/send": (params) => sessions.sendTab(params.sessionId, params.tabId, params.to),
    "bench/reopen": (params) => sessions.get(params.sessionId).bench.reopen(params.tabId),
    "terminal/create": (params) => sessions.createTerminal(params.agent, params.cwd),
    "terminal/open": async (params, socket) => {
      const { data } = socket;
      const { channel, after, cols, rows } = params;
      const terminal = sessions.get(params.sessionId).terminals.get(params.tabId);
      const { watching, opened } = terminal.watch(
        after,
        { cols, rows },
        (output) => void socket.send(packFrame(channel, output), true),
      );
      data.channels.get(channel)?.leave();
      data.channels.set(channel, watching);
      await opened;
      return null;
    },
    "terminal/resize": (params, { data }) => {
      data.channels.get(params.channel)?.resize({ cols: params.cols, rows: params.rows });
      return null;
    },
    "terminal/install": async ({ sessionId }) => {
      await sessions.runInstall(sessionId);
      return null;
    },
    "terminal/restart": async (params) => {
      await sessions.get(params.sessionId).terminals.get(params.tabId).restart();
      return null;
    },
    "desktop/open": async (params, socket) => {
      const { data } = socket;
      const { channel, control, comesBack, sound, display } = params;
      const { watching, opened } = desktop.watch(
        control,
        {
          send: (message) => void socket.send(packFrame(channel, message)),
          closed: (taken) => send(socket, { event: "desktop_closed", channel, taken }),
        },
        { sound, display, comesBack, after: data.channels.get(channel) },
      );
      data.channels.get(channel)?.leave();
      data.channels.set(channel, watching);
      return { ...(await opened), system: SYSTEM };
    },
    "desktop/clipboard": async (params, { data }) => {
      const watching = data.channels.get(params.channel);
      if (!watching) throw new Error("The desktop is not open any more");
      return await desktop.clipboard(watching, params.text);
    },
    "desktop/windows": () => desktop.windows(),
    "desktop/capture": ({ window }) => desktop.capture(window),
    "web/open": async (params, socket) => {
      const { channel, tabId, here } = params;
      if (!sessions.get(params.sessionId).bench.all.some(({ id, kind }) => id === tabOf(tabId) && kind === "web"))
        throw new Error("This tab is closed");
      const { watching, opened } = pages.open(
        tabId,
        here !== undefined,
        {
          send: (kind, payload) => void socket.send(packFrame(channel, Buffer.concat([Buffer.of(kind), payload]))),
          closed: (taken, why) => send(socket, { event: "web_closed", channel, taken, why }),
        },
        // On another computer it is one of a window there.
        socket.data.remote ? undefined : here,
      );
      socket.data.channels.get(channel)?.leave();
      socket.data.channels.set(channel, watching);
      return await opened;
    },
    "web/moved": ({ sessionId, tabId, url, title }) => {
      sessions.get(sessionId).bench.moveWeb(tabId, url, title);
      return null;
    },
    "web/icon": ({ sessionId, tabId, icon }) => {
      sessions.get(sessionId).bench.setIcon(tabId, icon);
      return null;
    },
    "web/install": async () => {
      await pages.install();
      return null;
    },
    "web/uninstall": async () => {
      await pages.uninstall();
      return null;
    },
    "web/clear": async () => {
      await pages.clear();
      return null;
    },
    "web/sites": async () => ({ sites: await pages.sites() }),
    "web/sign_out": async ({ site }) => {
      await pages.signOut(site);
      return null;
    },
    "web/link": async ({ on }) => {
      await pages.link(on);
      return null;
    },
    "window/open": async ({ notice }) => {
      await pages.openWindow(notice);
      return null;
    },
    "window/place": ({ on }) => done(pages.place(on)),
    "desktop/picture": () => desktop.picture(),
    "desktop/apps": () => apps.list(),
    "desktop/app_icon": ({ id }) => apps.icon(id),
    "channel/ack": (params, { data }) => {
      data.channels.get(params.channel)?.ack(params.bytes);
      return null;
    },
    "channel/close": (params, { data }) => {
      data.channels.get(params.channel)?.leave();
      data.channels.delete(params.channel);
      return null;
    },
    "app/open": async (params, { data }) => {
      const { server: its, view } = await sessions.get(params.sessionId).apps.view(params.appId);
      const { html, csp, mayCopy = false, wantsMicrophone = false } = view;
      const at = data.remote?.port || server.port;
      // As seen from the computer whose page it is: there the chats of all are on the same host names.
      const { name, of = devices.here } = serverOfKey(its);
      const key = of === (data.remote?.device ?? devices.here) ? name : serverKey(name, of);
      return { url: sandboxUrl(`http://${appHost(key)}:${at}`, csp), html, mayCopy, wantsMicrophone };
    },
    "app/call": ({ sessionId, appId, tool, arguments: args, ...how }) =>
      sessions.get(sessionId).apps.call(appId, tool, args, how),
    "app/read": (params) => sessions.get(params.sessionId).apps.read(params.appId, params.uri),
    "app/note": (params) => {
      sessions.get(params.sessionId).apps.note(params.appId, params.text, params.pressed);
      return null;
    },
    "config/set": (params) => {
      config.set(params);
      return null;
    },
    "computer_use/status": async () => ({
      ...(await computer.status()),
      program: options.holder ? toAllow(options.holder.program) : await responsibleProgram(),
    }),
    "computer_use/settings": (params) => {
      openPermission(params.permission, options.holder);
      return null;
    },
    "disk/status": () => diskAccess(options.access),
    "disk/settings": () => {
      openPermission("full_disk", options.access);
      return null;
    },
    "computer_use/stop": async ({ sessionId: one }) => {
      const { sessionId, others = [] } = computer.using ?? {};
      const all = sessionId === undefined ? [] : [sessionId, ...others];
      const ended = one === undefined ? all : all.filter((id) => id === one);
      await Promise.all(ended.map(async (id) => forOthers.stop(id) || (await cancel(id))));
      return null;
    },
    "computer_use/run": (params, socket) => forOthers.run(socket, params),
    "computer_use/release": (params) => {
      forOthers.release(params);
      return null;
    },
    "server/add": (params) => {
      servers.add(params.name, params.config);
      return null;
    },
    "server/edit": (params) => {
      servers.edit(params);
      return null;
    },
    "server/remove": (params) => {
      servers.remove(params.name);
      return null;
    },
    "server/switch": (params) => {
      servers.switch(params.name, params.on);
      return null;
    },
    "server/share": ({ name, on, id }) => {
      servers.share(name, on, id);
      if (!on) serversForOthers.close(name);
      return null;
    },
    "server/sign_in": (params) => servers.signIn(params),
    "server/sign_in_tab": (params) => signInTabs.open(params),
    "store/apps": () => marketplace.apps(),
    "store/picture": ({ id }) => marketplace.picture(id),
    "server/logo": ({ name }) => servers.logo(name),
    "server/stay": async ({ name, of }) => {
      if (of === undefined) servers.get(name).stay();
      else
        await othersNow()
          .find(({ id }) => id === of)
          ?.askServer("server/stay", { name });
      return null;
    },
    "server/tools": (params) => serversForOthers.tools(params),
    "server/view": (params) => serversForOthers.view(params),
    "server/read": (params) => serversForOthers.read(params),
    "server/call": (params, socket) => serversForOthers.call(socket, params),
    "server/cancel": ({ call }, socket) => {
      serversForOthers.cancel(socket, call);
      return null;
    },
    "server/rest": ({ sessionId }, socket) => {
      serversForOthers.rest(socket, sessionId);
      return null;
    },
    "server/let_go": ({ sessionId }, socket) => {
      serversForOthers.letGo(socket, sessionId);
      return null;
    },
    "server/connect": async (params) => {
      await servers.connect(params.name);
      return null;
    },
    "server/version": ({ name }) => servers.get(name).version(),
    "server/update": async ({ name }) => {
      await servers.restart(name);
      return null;
    },
    "account/read": () => account.read({ toShow: true }),
    "account/sign_up": (params) => account.signUp(params),
    "account/sign_in": (params) => account.signIn(params),
    "account/verified": () => account.verified(),
    "account/recover": (params) => account.recover(params),
    "account/start_over": () => account.startOver(),
    "account/forgot": (params) => done(account.forgot(params)),
    "account/login_code": () => account.loginCode(),
    "account/controlled_code": () => account.controlledCode(),
    "account/show_scan": () => account.showScan(),
    "account/scanned": (params) => account.scanned(params),
    "account/let_in": (params) => done(account.letIn(params)),
    "account/peek": (params) => account.peek(params),
    "account/join": (params) => done(account.join(params)),
    "account/change_password": (params) => done(account.changePassword(params)),
    "account/set_password": (params) => done(account.setPassword(params)),
    "account/recovery_code": (params) => account.recoveryCode(params),
    "account/remove_device": (params) => done(account.removeDevice(params)),
    "account/remove_passkey": (params) => done(account.removePasskey(params)),
    "account/sign_out": () => done(account.signOut()),
    "account/delete": (params) => account.delete(params),
    "file/read": ({ sessionId, ...file }, socket) =>
      news({
        look: () => sessions.get(sessionId).readFile(file),
        isWanted: () => sockets.has(socket),
        where: () => sessions.get(sessionId).whereFile(file.path),
        follows: `${sessionId} ${file.path}`,
        known: file.known,
      }),
    "file/part": async ({ sessionId, channel, ...which }, socket) => {
      socket.send(packFrame(channel, await sessions.get(sessionId).readPart(which)));
      return null;
    },
    "file/write": ({ sessionId, ...file }) => sessions.get(sessionId).writeFile(file),
    "file/list": ({ sessionId, folders, known }, socket) =>
      news({
        look: sessions.get(sessionId).listFiles(folders, known),
        isWanted: () => sockets.has(socket),
        where: () => sessions.get(sessionId).whereListed(folders),
        follows: [sessionId, ...folders].join("\n"),
        known,
      }),
    "file/find": (params) => sessions.get(params.sessionId).findFiles(params.text),
    "file/where": (params) => sessions.get(params.sessionId).whereIs(params.path),
    "folder/list": (params) => listFolders(params.path),
    "folder/create": (params) => createFolder(params.path, params.name),
    "folder/icon": (params) => {
      folderIcons.set(params.path, params.icon);
      toAll({ event: "folder_icons", folderIcons: folderIcons.all() });
      return null;
    },
    "notices/set": ({ done, push }, { data }) => {
      if (push && !isPushService(push.endpoint)) throw new Error("Veynode does not know this browser's push service");
      if (push) pushes.set({ push, done, device: data.remote?.device });
      // Every browser here has a push service. Only the window has none, and hears it also while it is closed.
      else if (data.remote) data.notices = { done };
      else pushes.setWindow({ done });
      return null;
    },
    "notices/remove": ({ endpoint }, { data }) => {
      data.notices = undefined;
      if (endpoint === undefined && !data.remote) pushes.setWindow(undefined);
      if (endpoint !== undefined) pushes.keep(({ push }) => push.endpoint !== endpoint);
      return null;
    },
    "notices/attend": ({ ago }, { data }) => {
      if (ago === null) notices.leave(data);
      data.attendedAt = ago === null ? undefined : Date.now() - ago;
      if (ago !== null) updates?.used(Date.now() - ago);
      notices.look();
      return null;
    },
    "notices/allow": async ({ ask }) => ({ let: await (ask ? systemNotices.ask() : systemNotices.status()) }),
    "notices/show": ({ notice }) => done(systemNotices.show(notice)),
    "scheduled/set": ({ id, task }) => scheduled.set(task, id),
    "scheduled/remove": ({ id }) => {
      scheduled.remove(id);
      return null;
    },
    "scheduled/run": ({ id }) => {
      scheduled.run(id);
      return null;
    },
    "scheduled/pause": ({ id, paused }) => {
      scheduled.pause(id, paused);
      return null;
    },
    "scheduled/see": ({ id }) => {
      scheduled.see(id);
      return null;
    },
    "scheduled/forbid": ({ id, allowance }) => {
      scheduled.forbid(id, allowance);
      return null;
    },
    "scheduled/result": ({ id, run }) => scheduled.resultOf(id, run),
    "update/check": () => done(updating().check()),
    "update/now": ({ anyway }) => updating().change(anyway),
  };

  async function answer<M extends Method>(method: M, params: Params<M>, socket: Socket): Promise<Results[M]> {
    if (socket.data.remote && ONLY_HERE.test(method))
      throw new Error("Only Veynode on that computer itself can do this");
    return await answers[method](params, socket);
  }

  function begin(socket: Socket): void {
    sockets.add(socket);
    send(socket, {
      event: "hello",
      protocol: PROTOCOL_VERSION,
      oldest: OLDEST_PROTOCOL,
      agents: agents.installed(),
      removedAgents: agents.removed(),
      sessions: sessions.list(),
      global: { session: sessions.global.session, bench: benchFor(socket, sessions.global.bench.state) },
      running: running.all(),
      folderIcons: folderIcons.all(),
      servers: servers.list(),
      config: config.get(),
      computerUse: computer.using,
      hasScreen: computer.isThere,
      name: thisComputer(),
      system: SYSTEM,
      hasDesktop: hasDesktop(),
      canPreventSleep: options.holdOffSleep !== undefined,
      webEngines: pages.engines,
      update: updates?.now,
      scheduled: scheduled.told(),
      ...(socket.data.remote ? { computers: [] } : { computers: devices.list(), here: devices.here }),
    });
  }

  let isStopping = false;

  async function hear(socket: Socket, message: string | Uint8Array): Promise<void> {
    // Without an answer the page asks the next node. An answer would say that it was done.
    if (isStopping) return;
    if (typeof message !== "string") {
      if (message.length < 4) return socket.close(1007, "Not a channel's message");
      const { channel, payload } = readFrame(message);
      updates?.used();
      // One that was closed a moment ago may still get some.
      return socket.data.channels.get(channel)?.type(payload);
    }
    let id: number | undefined;
    try {
      const request = parseRequest(message);
      id = request.id;
      const said = JSON.stringify({ id, result: await answer(request.method, request.params, socket) });
      if (socket.aside && said.length > LONG && !IN_ORDER.test(request.method)) socket.aside(said);
      else socket.send(said);
    } catch (error) {
      if (error instanceof InvalidRequest) id = error.id;
      // Nobody to answer to.
      if (id === undefined) return socket.close(1007, "Not a request");
      send(socket, { id, error: error instanceof Error ? error.message : String(error) });
    }
  }

  function end(socket: Socket): void {
    sockets.delete(socket);
    for (const channel of socket.data.channels.values()) channel.leave();
    forOthers.left(socket);
    serversForOthers.left(socket);
    drafts.leave(socket.data.draft);
    socket.data.search?.abort();
    for (const find of socket.data.finds?.values() ?? []) find.abort();
    // Not `leave`: a line that broke may have been dead for a while, with what the agent said last never shown.
    notices.look();
  }

  function serveRemote(stream: Stream, remote: NonNullable<Browser["remote"]>, aside: (message: string) => void): void {
    const socket: Socket = {
      data: { open: new Map(), paused: new Set(), channels: new Map(), remote, icons: new Map() },
      send: stream.send,
      aside,
      close: () => {
        stream.close();
        end(socket);
      },
    };
    stream.onMessage = (message) => void hear(socket, message);
    stream.onClose = () => end(socket);
    begin(socket);
  }

  entry.port = server.port ?? 0;
  servers.port = server.port ?? 0;
  servers.start();
  awake.settle();

  return {
    port: server.port,
    /** `goesOn`: it starts again at once, and the agents at work wait for it. */
    stop: async (goesOn = false) => {
      isStopping = true;
      if (goesOn) await sessions.hold();
      config.close();
      drafts.close();
      notices.stop();
      shots.watch(false);
      updates?.stop();
      scheduled.close();
      sessions.close();
      const ended = agentsEnded();
      options.terminals.close();
      following.close();
      syncing.close();
      history.close();
      agents.close();
      signInTabs.close();
      desktop.stop();
      await pages.stop();
      await computer.close();
      clearInterval(confirming);
      line.keep(undefined);
      others.stop();
      await devices.stop();
      await servers.close();
      await ended;
      await server.stop(true);
    },
  };
}
