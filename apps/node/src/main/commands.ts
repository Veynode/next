import { askOnPage } from "@veynode/link";
import type { Notice } from "@veynode/protocol";
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, sep } from "node:path";

import { appsFolder, removePlaced } from "../bench/web/app-place";
import { TerminalClient } from "../bench/terminal-client";
import { hasDesktop } from "../bench/displays";
import { isInstalled, isPackaged, isWindows, quoted } from "../programs";
import { thisComputer } from "../server/devices";
import { AccountStore } from "../store/account-store";
import type { Command, Options } from "./arguments";
import { askNode } from "./ask-node";
import { openDesktop, wantsApp } from "./desktop";
import { erase, whatIsKept } from "./erase";
import {
  begin,
  end,
  find,
  type Here,
  isTaken,
  logOf,
  notRunning,
  older,
  pageOf,
  show,
  start as startHere,
  startsByItself,
  startWords,
  stop,
} from "./background";
import { hasColors, type Hint, welcome } from "./greeting";
import { login, logout, readWish } from "./login";
import { gatewayWords, keepGateway, ownGateway, usualGateway } from "./own-gateway";
import { agrees, person } from "./person";
import { LINK, removeService } from "./service";
import { status } from "./status";

type Given = Pick<Command, "words" | "options">;

/** Undefined: it is to run in this terminal. */
export async function start(here: Here, options: Options): Promise<string | undefined> {
  const running = await find(here);
  // From its source it is not a program of its own that the system could start.
  const isForeground = options.foreground || !isInstalled;
  if (running && isForeground) throw new Error(`Veynode ${running.version} runs already. End it first: vn stop`);
  const isAnother = await keepGateway(here.home, options);
  if (isForeground) return undefined;
  if (running && isAnother) await stop(here, running, true);
  const begun = await begin(here);
  // Later the person knows where it is, and a page that is open connects by itself.
  if (here.isFirst && process.stdout.isTTY) show(pageOf(here));
  const own = options.gateway ? [gatewayWords(ownGateway(here.home)!)] : [];
  // For a script, and an agent, what it says stays as it was.
  if (!hasColors()) return [startWords(here, begun), ...own].join("\n");
  const more = [begun.running && older(begun.running).trim(), begun.note, ...own].filter((words) => !!words);
  const lines = more.flatMap((words) => words!.split("\n"));
  return welcome("Veynode runs in the background", hints(here), pageOf(here), lines, process.stdout.columns);
}

/** What they can do next, the most useful first. */
function hints({ home }: Here): Hint[] {
  // As a person can type it here: what install.sh has just put there, the shell may not find by its short name yet.
  const vn = Bun.which("vn") || isWindows || !existsSync(LINK) ? "vn" : "~/.local/bin/vn";
  const isInAccount = new AccountStore(home).now() !== undefined;
  const hasWindow = hasDesktop() && !process.env.SSH_CONNECTION;
  return [
    ...(isInAccount ? [] : [[`${vn} login`, "use it on your phone"] satisfies Hint]),
    ...(hasWindow ? [[`${vn} desktop`, "open it as an app"] satisfies Hint] : []),
    [`${vn} stop`, "stop it"],
  ];
}

/** `run`: in this terminal, as from its source it is not a program of its own that the system could start. */
export async function desktop(here: Here, run: () => Promise<void>): Promise<string | undefined> {
  const running = await find(here);
  const isForeground = !running && !isInstalled;
  if (isForeground) await run();
  else if (!running) console.log(await startHere(here));
  else if (older(running)) console.log(`Veynode ${running.version} runs here.${older(running)}`);
  const isApp = here.isUsual && !isForeground && !isPackaged && (await wantsApp(here.home, person()));
  const opened = openDesktop(askNode(here), isApp);
  // What has just started in this terminal goes on without a window.
  if (isForeground) await opened.catch((error: Error) => console.error(error.message));
  else await opened;
  return isForeground ? undefined : "Opened its window";
}

/** A notification was pressed, whose chat the window is to show: see server/system-notices.ts. */
export async function openNotice(here: Here, notice: string): Promise<void> {
  if (!(await find(here))) await startHere(here);
  await askNode(here)("window/open", { notice: JSON.parse(notice) as Notice });
}

/** Each answers with what to say. */
export const COMMANDS = {
  stop: async (here: Here) => {
    if (!(await end(here))) {
      if (await isTaken(here.port)) throw new Error(await notRunning(here));
      return "Veynode does not run";
    }
    return `Veynode has stopped${startsByItself(here) ? ", until you log in again. vn uninstall ends it for good" : ""}`;
  },
  restart: async (here: Here) => {
    await end(here, true);
    return await startHere(here);
  },
  status: async (here: Here, { options }: Given) => {
    const { text, isRunning } = await status(here, options.json === true);
    if (!isRunning) process.exitCode = 3;
    return text;
  },
  logs: async ({ home }: Here, { options }: Given) => {
    const log = logOf(home);
    if (!existsSync(log)) return "There is no log yet";
    const last = `Get-Content -Encoding utf8 -Tail 100 ${options.follow ? "-Wait " : ""}-LiteralPath ${quoted(log)}`;
    const command = isWindows
      ? ["powershell.exe", "-NoProfile", "-Command", last]
      : ["tail", "-n", "100", ...(options.follow ? ["-F"] : []), log];
    process.exitCode = await Bun.spawn(command, { stdio: ["ignore", "inherit", "inherit"] }).exited;
    return undefined;
  },
  open: async (here: Here) => {
    if (!(await find(here))) await startHere(here);
    return show(pageOf(here)) ? `Opened ${here.origin}` : `Open this in a browser on this computer: ${pageOf(here)}`;
  },
  login: async (here: Here, { words, options }: Given) => {
    const wish = readWish(words, options, usualGateway(here.home));
    const somebody = person();
    const isShown = somebody !== undefined && !options["no-open"];
    const reach = async () => {
      const running = await find(here);
      if (!running) console.log(`Veynode does not run. Starting it\n${await startHere(here)}`);
      else if (older(running) && running.pid === undefined)
        throw new Error(
          `Veynode ${running.version} runs in a terminal of yours, and is too old for this. End it there, with Ctrl+C, and then run this again`,
        );
      else if (older(running)) console.log(`Veynode ${running.version} runs here.${older(running)}`);
      return askNode(here);
    };
    const onPage = async (gateway: string, name = thisComputer()) => {
      const { page, word, code } = await askOnPage(gateway, name, wish.controlled);
      const isOpen = isShown && show(page);
      console.log(
        `${isOpen ? "Sign in on the page that has opened, or here" : "Open this in a browser, on any device"}:\n\n  ${page}\n\n` +
          `Add this computer there if the page shows the code ${word}. This waits for it, and then asks you here once more; Ctrl+C ends it`,
      );
      return await code();
    };
    const said = await login(wish, somebody, reach, onPage);
    // Else they are on a page already.
    if (isShown && wish.code) show(pageOf(here));
    return said;
  },
  logout: async (here: Here, { options }: Given) => {
    if (!(await find(here))) throw new Error("Veynode does not run. Start it with vn, and then run vn logout again");
    return await logout(options.yes === true, person(), askNode(here));
  },
  /** The program itself stays: whoever put it there takes it away. The chats too, but with `--erase`. */
  uninstall: async (here: Here, { options }: Given) => {
    const erases = options.erase === true;
    const question = erases
      ? `Stop Veynode and its terminals for good, take this computer out of your account, and delete all of ${here.home}?\n` +
        `This cannot be undone. It has:\n${whatIsKept(here.home)
          .map((one) => `- ${one}`)
          .join("\n")}`
      : "Stop Veynode and its terminals for good, and take this computer out of your account? The chats here stay.";
    const somebody = person();
    if (!options.yes && !somebody)
      throw new Error(`There is nobody to ask. To do it all the same: vn uninstall ${erases ? "--erase " : ""}--yes`);
    if (!options.yes && !(await agrees(somebody!, question))) throw new Error("Nothing was changed");
    const running = await find(here);
    // One that hangs may still write there.
    if (erases && !running && (await isTaken(here.port)))
      throw new Error(`Nothing was deleted. ${await notRunning(here)}`);
    if (running) {
      const ask = askNode(here, true);
      // Else it would stay in the list of the others, where nobody could reach it.
      if (await ask("account/read", {})) await ask("account/sign_out", {});
      await stop(here, running);
    }
    if (here.isUsual) {
      await removeService();
      await removePlaced(appsFolder());
    }
    // They go on without it, and would do so for ever.
    await new TerminalClient(here.home, []).keep([]);
    // It did not run, so nobody could tell the account.
    const left = new AccountStore(here.home).now();
    if (erases) await erase(here.home);
    const programs = join(here.root, "program");
    const gone = (...paths: string[]) =>
      `${isWindows ? "Remove-Item -Recurse -Force" : "rm -r"} ${paths.map((path) => quoted(path)).join(isWindows ? ", " : " ")}`;
    const isFromScript = existsSync(programs) && process.execPath.startsWith(realpathSync(programs) + sep);
    // What `vn desktop` and the web pages run in.
    const browser = join(here.root, "electron");
    const signIns = join(here.home, "web");
    // What macOS lets see and control this computer, and what the agents and updates needed.
    const holder = join(here.root, "computer-use");
    const others = [
      holder,
      join(here.root, "access"),
      join(here.root, "notices"),
      join(here.root, "claude-agent-sdk"),
      join(here.root, "update"),
    ].filter(existsSync);
    const remove = isPackaged
      ? "Settings of Windows, Apps, Installed apps, Veynode, Uninstall"
      : isFromScript
        ? gone(programs, ...(isWindows ? [] : [join(homedir(), ".local/bin/vn")]))
        : `${isWindows ? "npm.cmd" : "npm"} uninstall -g @veynode/cli`;
    return [
      "Veynode has stopped, and does not start by itself any more",
      ...(left ? [`${left.email}'s account still lists this computer: remove it there, in Settings`] : []),
      `To remove it: ${remove}`,
      ...(existsSync(browser) ? [`And the browser it got: ${gone(browser)}`] : []),
      ...(existsSync(signIns) ? [`And where web pages signed you in: ${gone(signIns)}`] : []),
      ...(others.length > 0 ? [`And what else it got: ${gone(...others)}`] : []),
      ...(existsSync(holder)
        ? [
            "And if macOS allowed it to see and control this computer: remove Veynode Computer Use in System Settings, Privacy & Security, from Accessibility and Screen Recording",
          ]
        : []),
      ...(erases
        ? [
            `All that was in ${here.home} is deleted`,
            `What is not there: a browser that you used it in keeps a copy of recent chats, until you delete the data of ${here.origin} in its settings. And agents such as Claude Code keep a history of their own`,
          ]
        : [`Your chats stay in ${here.home}. To delete them: ${gone(here.home)}`]),
    ].join("\n");
  },
};
