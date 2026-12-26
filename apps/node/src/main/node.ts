import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { version } from "../../package.json";
import { AgentKeeper } from "../acp/agent-keeper";
import { agentsIn } from "../acp/agents";
import { KnownAgents } from "../acp/known-agents";
import { canHoldOffSleep, holdOffSleep } from "../acp/awake";
import { Desktop, findEngine } from "../bench/desktop";
import { hasDesktop } from "../bench/displays";
import { TerminalClient } from "../bench/terminal-client";
import { appsFolder } from "../bench/web/app-place";
import type { AgentBrowserProgram } from "../bench/web/agent-browser";
import { WebPages } from "../bench/web/pages";
import { shrinkWith } from "../bench/windows";
import { McpConfigStore } from "../mcp/config";
import { serve, type ServerOptions } from "../server";
import { AccountStore } from "../store/account-store";
import { ConfigStore } from "../store/config";
import { FolderIconStore } from "../store/folder-icons";
import { ScheduledStore } from "../store/scheduled-store";
import { runningNode } from "../store/link-key";
import { PushStore } from "../store/push-store";
import { SessionStore } from "../store/session-store";
import { besideCode, besideProgram, isInstalled, isPackaged, isWindows, itself } from "../programs";
import { hasFullDisk } from "./access";
import { type Here, pageOf, portIsTaken } from "./background";
import { greet } from "./greeting";
import { placeHolder } from "./holder";
import { ownGateway, portTaken, usualGateway } from "./own-gateway";
import { lasting } from "./service";
import { updaterFor } from "./updater";

type Options = Here & {
  dev: boolean;
  /** Which of those in development it is: see main.ts. */
  nth: number;
  origins: string[];
  /** The file this program was started with, where it is not compiled. */
  script: string;
  /** No terminal is there to end it, or to show anything on. */
  isBackground: boolean;
  /** The program that holds the permissions of macOS for this one: see access.ts. */
  heldBy?: string | undefined;
};

const EXE = isWindows ? ".exe" : "";

/** The program for computer use, where there is one for this kind of computer. */
function agentDesktop(): string | undefined {
  const path = isInstalled
    ? besideProgram("computer", `agent-desktop${EXE}`)
    : join(
        dirname(fileURLToPath(import.meta.resolve("agent-desktop/package.json"))),
        `bin/agent-desktop-${process.platform}-${process.arch}${EXE}`,
      );
  return existsSync(path) ? path : undefined;
}

/** The program agent-browser, and what it tells agents of itself. */
function agentBrowser(): AgentBrowserProgram | undefined {
  const found = (): AgentBrowserProgram => {
    if (isInstalled)
      return { program: besideProgram("browser", `agent-browser${EXE}`), skills: besideProgram("browser", "skills") };
    return agentBrowserIn(fileURLToPath(import.meta.resolve("agent-browser/package.json")));
  };
  try {
    const brought = found();
    return existsSync(brought.program) ? brought : undefined;
  } catch {
    // None is made for this kind of computer.
    return undefined;
  }
}

/** `about`: its package.json. The program for each kind of computer is a package of its own, which only that one knows. */
function agentBrowserIn(about: string): AgentBrowserProgram {
  // For Windows there is one kind, which also runs on an ARM processor.
  const kind = isWindows
    ? "win32-x64-msvc"
    : `${process.platform}-${process.arch}${process.platform === "linux" ? "-gnu" : ""}`;
  const own = createRequire(about).resolve(`@agent-browser/cli-${kind}/package.json`);
  return { program: join(dirname(own), `bin/agent-browser${EXE}`), skills: join(dirname(about), "skill-data") };
}

async function start(options: ServerOptions, here: Options): Promise<ReturnType<typeof serve>> {
  try {
    return serve(options);
  } catch (error) {
    if ((error as { code?: string }).code !== "EADDRINUSE") throw error;
    const running = await runningNode(options.port, options.origins[0]!, options.key);
    const why = running ? `Veynode ${running.version} runs already` : portIsTaken(here);
    if (!running && !here.isBackground) throw new Error(why);
    console.log(why);
    // Else the system would try again and again, and start this one when the person ends that.
    process.exit(0);
  }
}

/** Loads the person's own gateway, if they want one: its code is large. It starts when it is called. */
async function loadGateway(home: string, web: string | undefined) {
  const own = ownGateway(home);
  if (!own) return undefined;
  const { serveGateway } = await import("./gateway");
  return () => {
    try {
      const gateway = serveGateway({ ...own, home: join(home, "gateway"), web });
      console.log(`Your gateway runs: ${own.url}`);
      return gateway;
    } catch (error) {
      throw (error as { code?: string }).code === "EADDRINUSE" ? new Error(portTaken(own.port)) : error;
    }
  };
}

/** Serves this computer until the program is told to end. */
export async function runNode(here: Options): Promise<void> {
  const { dev, nth, port, origins, key, root, home, script, isBackground, heldBy } = here;
  /** In development what the last `bun run build` made. */
  const built = (name: string) => (isInstalled ? besideProgram(name) : resolve(dirname(script), "../dist", name));
  /** The servers of Veynode's own Apps are programs of their own; in development `bun run --cwd apps/git build`. */
  const programs = isInstalled ? besideCode("apps") : resolve(dirname(script), "../..");

  const brought = built("holder");
  const holder = process.platform === "darwin" ? placeHolder(brought, root, "computerUse") : undefined;
  // Without a desktop there are no apps to use.
  const agentDesktopProgram = hasDesktop() ? agentDesktop() : undefined;
  /** Only a Mac has it. */
  const displays = built("displays");
  /** The same. */
  const macApps = built("mac-apps");
  if (process.platform === "darwin") shrinkWith(macApps);
  /** What hears the keys that send a window to a chat. */
  const keys = process.platform === "darwin" ? macApps : built(isWindows ? "window-keys.exe" : "window-keys");
  // Under Wayland no program gets a picture of a single window.
  const hands =
    agentDesktopProgram === undefined || (process.platform === "linux" && process.env.WAYLAND_DISPLAY)
      ? undefined
      : [...(holder === undefined ? [] : [holder]), agentDesktopProgram];
  // It is part of the code, so that the page is always the one of this version.
  const client = isInstalled ? besideCode("client") : undefined;

  const [program, ...words] = itself(script) as [string, ...string[]];
  /** What goes on without this one needs a holder that does too. */
  const host = [...(heldBy === undefined ? [] : [heldBy]), program, ...words];
  /** Whoever starts the window from the Dock has not set it. On Windows there is no program that would. */
  const inFolder = process.env.VEYNODE_HOME === undefined || isWindows ? [] : ["/usr/bin/env", `VEYNODE_HOME=${root}`];

  const noticesApp = process.platform === "darwin" ? placeHolder(join(brought, "notices"), root, "notices") : undefined;
  const noticeProgram = noticesApp
    ? { program: noticesApp, command: isInstalled ? [...inFolder, lasting(program), ...words, "notice"] : undefined }
    : undefined;

  const web = new WebPages({
    home,
    own: isPackaged ? besideProgram("electron") : join(root, "electron"),
    program: isInstalled ? besideCode("window") : built("window"),
    icon: isInstalled ? besideProgram("icon.icns") : undefined,
    agentBrowser: agentBrowser(),
    command: isInstalled && !isPackaged ? [...inFolder, lasting(program), ...words, "desktop"] : undefined,
    // Another one beside it, as in a trial, would take its place there.
    apps: here.isUsual && !isPackaged ? appsFolder() : undefined,
    alone: process.platform === "darwin" ? [program, ...words, "alone", "--"] : undefined,
    page: pageOf(here),
  });
  let server: ReturnType<typeof serve> | undefined;
  let gateway: { stop(): Promise<void> } | undefined;
  let stopping: Promise<void> | undefined;
  const stop = (goesOn = false) =>
    void (stopping ??= Promise.resolve(server?.stop(goesOn))
      .then(() => gateway?.stop())
      .then(() => process.exit(0)));
  const options: ServerOptions = {
    port,
    origins,
    key,
    onStop: stop,
    client,
    agents: new KnownAgents(
      agentsIn(root, { file: join(home, "codex-line"), command: [program, ...words, "codex"] }),
      home,
    ),
    store: new SessionStore(home),
    folderIcons: new FolderIconStore(home),
    pushes: new PushStore(home),
    noticeProgram,
    scheduled: new ScheduledStore(home),
    mcpServers: new McpConfigStore(home),
    ownPrograms: { git: [process.execPath, join(programs, "git/dist/main.js")] },
    terminals: new TerminalClient(home, [...host, "terminals"]),
    keeper: new AgentKeeper(home, [...host, "agents"]),
    desktop: new Desktop(
      home,
      () => findEngine(home, isInstalled ? besideProgram("screen-relay") : undefined),
      holder,
      hands && { hands, ...(existsSync(displays) && { displays }) },
    ),
    macApps: existsSync(macApps) ? macApps : undefined,
    windowKeys: existsSync(keys) ? keys : undefined,
    hands,
    web,
    updater: updaterFor(here, isBackground, () => web.hasWindow),
    agentDesktop: agentDesktopProgram,
    holder: holder === undefined ? undefined : { program: holder, guide: join(brought, "permission-guide") },
    access:
      heldBy === undefined ? undefined : { program: heldBy, guide: join(brought, "permission-guide"), hasFullDisk },
    holdOffSleep: canHoldOffSleep() ? holdOffSleep : undefined,
    account: new AccountStore(home),
    gateway: usualGateway(home),
    config: new ConfigStore(home),
    peers: { port: dev ? 11432 + 100 * nth : 11431 },
  };
  const startGateway = await loadGateway(home, client);
  server = await start(options, here);
  // Another version may come into this one's place by hand while it runs, and a chat needs this later. It is small.
  void import("../acp/connection");
  // With no wait in between: where it cannot start, nobody has found the node running either.
  gateway = startGateway?.();
  // The log of a container or a service is read by others too: without the key.
  if (isBackground) console.log(`Veynode ${version} runs`);
  else console.log(greet(`Veynode runs: ${process.stdout.isTTY ? pageOf(here) : here.origin}\nCtrl+C ends it`));

  process.on("SIGINT", () => stop());
  process.on("SIGTERM", () => stop());
  // The terminal it runs in was closed. Without one it is there to stay, as with `nohup`: that has to be said, as the
  // Node that npm's `vn` starts with takes back what nohup did.
  process.on("SIGHUP", process.stdout.isTTY ? () => stop() : () => {});
}
