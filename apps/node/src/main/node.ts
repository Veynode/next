import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { version } from "../../package.json";
import { agentsIn } from "../acp/agents";
import { holdOffSleep } from "../acp/awake";
import { Desktop, findEngine } from "../bench/desktop";
import { hasDesktop } from "../bench/displays";
import { TerminalClient } from "../bench/terminal-client";
import { WebPages } from "../bench/web/pages";
import { McpConfigStore } from "../mcp/config";
import { serve, type ServerOptions } from "../server";
import { AccountStore } from "../store/account-store";
import { ComputerStore } from "../store/computer-store";
import { ConfigStore } from "../store/config";
import { FolderIconStore } from "../store/folder-icons";
import { linkKey, runningNode } from "../store/link-key";
import { OwnAppStore } from "../store/own-apps";
import { SessionStore } from "../store/session-store";
import { placeHolder } from "./holder";

type Options = {
  dev: boolean;
  /** Which of those in development it is: see main.ts. */
  nth: number;
  port: number;
  origins: string[];
  /** Veynode's folder, and in it the one with this node's data. */
  root: string;
  home: string;
  /** The file this program was started with, where it is not compiled. */
  script: string;
  /** It is about to open in a window of its own, and not in the person's browser. */
  isWindow: boolean;
};

const compiled = Bun.isStandaloneExecutable;
/** What this program's build put beside it. */
const beside = (...path: string[]) => join(dirname(process.execPath), ...path);

/** The program for computer use, where there is one for this kind of computer. */
function agentDesktop(): string | undefined {
  const end = process.platform === "win32" ? ".exe" : "";
  const path = compiled
    ? beside("computer", `agent-desktop${end}`)
    : join(
        dirname(fileURLToPath(import.meta.resolve("agent-desktop/package.json"))),
        `bin/agent-desktop-${process.platform}-${process.arch}${end}`,
      );
  return existsSync(path) ? path : undefined;
}

/**
 * Shows a page in the person's browser, where somebody sits at this computer. Only on a Mac: elsewhere the browser keeps
 * the address among its arguments, which every account on the computer can read. It is on the terminal in any case.
 */
function show(url: string): void {
  if (process.platform === "darwin" && process.stdout.isTTY && !process.env.SSH_CONNECTION) Bun.spawn(["open", url]);
}

/** With another node of this person's on the port it only says where that one is. */
async function start(options: ServerOptions, page: string): Promise<ReturnType<typeof serve>> {
  try {
    return serve(options);
  } catch (error) {
    if ((error as { code?: string }).code !== "EADDRINUSE") throw error;
    const running = await runningNode(options.port, options.origins[0]!, options.key);
    if (running === undefined)
      throw new Error(`port ${options.port} is taken, by another program or by Veynode of another account`);
    console.log(`Veynode ${running} already runs: ${page}`);
    if (running !== version) console.log(`This is ${version}. For it, end that one with Ctrl+C and run vn again`);
    show(page);
    process.exit(0);
  }
}

/** Serves this computer until the program is told to end. */
export async function runNode({ dev, nth, port, origins, root, home, script, isWindow }: Options): Promise<void> {
  const isFirst = !existsSync(home);
  /** Vite passes its page on to phones too, which could not know it. */
  const key = dev ? "" : linkKey(home);
  /** What is behind the `#` goes to no server. */
  const page = key === "" ? origins[0]! : `${origins[0]}/#key=${key}`;
  /** In development what the last `bun run build` made. */
  const built = (name: string) => (compiled ? beside(name) : resolve(dirname(script), "../dist", name));
  /** The servers of Veynode's own Apps are programs of their own; in development `bun run --cwd apps/git build`. */
  const programs = compiled ? beside("apps") : resolve(dirname(script), "../..");

  const brought = built("holder");
  const holder = process.platform === "darwin" ? placeHolder(brought, root) : undefined;
  // Without a desktop there are no apps to use.
  const agentDesktopProgram = hasDesktop() ? agentDesktop() : undefined;
  /** On a Mac: it knows which window is in front. agent-desktop moves that for a phone. */
  const frontWindow = built("front-window");

  const options: ServerOptions = {
    port,
    origins,
    key,
    // `--asset` of the build puts it into the program, so that the page is always the one of this version.
    client: compiled ? join(import.meta.dir, "client") : undefined,
    agents: agentsIn(root),
    store: new SessionStore(home),
    folderIcons: new FolderIconStore(home),
    mcpServers: new McpConfigStore(home),
    ownApps: new OwnAppStore(home),
    ownPrograms: { git: [process.execPath, join(programs, "git/dist/main.js")] },
    terminals: new TerminalClient(home, [process.execPath, ...(compiled ? [] : [script]), "terminals"]),
    desktop: new Desktop(
      home,
      () => findEngine(home, compiled ? beside("screen-relay") : undefined),
      holder,
      // Under Wayland no program gets a picture of a single window.
      agentDesktopProgram === undefined || (process.platform === "linux" && process.env.WAYLAND_DISPLAY)
        ? undefined
        : {
            hands: [...(holder === undefined ? [] : [holder]), agentDesktopProgram],
            ...(existsSync(frontWindow) && { front: frontWindow }),
          },
    ),
    web: new WebPages({
      home,
      own: join(root, "electron"),
      program: built("window"),
      command: compiled ? [process.execPath, "desktop"] : undefined,
      page,
    }),
    agentDesktop: agentDesktopProgram,
    holder: holder === undefined ? undefined : { program: holder, guide: join(brought, "permission-guide") },
    holdOffSleep,
    computers: new ComputerStore(home),
    // Another one for work on the service itself: see apps/relay-cf.
    account: new AccountStore(home, process.env.VEYNODE_ACCOUNTS ?? "https://beta.veynode.com"),
    onAsking: ({ name }, isSeen) => {
      // Without the number, so that it has to be read from the browser: then this program compares the two.
      console.log(`${name} wants to control this computer. To allow it: vn allow, and the number that it shows`);
      if (!isSeen) show(page);
    },
    config: new ConfigStore(home),
    peers: { port: dev ? 11432 + 100 * nth : 11431 },
  };
  const server = await start(options, page);
  console.log(`Veynode runs: ${page}\nCtrl+C ends it`);
  // Later the person knows where it is, and a page that is open connects by itself.
  if (compiled && isFirst && !isWindow) show(page);

  let stopping: Promise<void> | undefined;
  const stop = () => void (stopping ??= server.stop().then(() => process.exit(0)));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  // The terminal it runs in was closed. Without one it is there to stay, as with `nohup`: that has to be said, as the
  // Node that npm's `vn` starts with takes back what nohup did.
  process.on("SIGHUP", process.stdout.isTTY ? stop : () => {});
}
