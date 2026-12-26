import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { version } from "../package.json";
import { type Command, readCommand, Usage } from "./main/arguments";
import type { Here } from "./main/background";
import { isInstalled, itself } from "./programs";
import { linkKey } from "./store/link-key";

const HELP = `Usage: vn <command>

  start       Start Veynode, as vn alone does; from then on it starts by itself
  stop        Stop it; the terminals in it go on
  restart     Stop it and start it again, in the version that is installed
  status      Whether it runs, its address and account (--json)
  logs [-f]   What it wrote last; -f follows
  open        Open its page
  desktop     Open it in a window of its own, for which it gets Electron the first time
  login       Put this computer in your account
  logout      Take it out of your account (-y: do not ask)
  uninstall   Take it out of your account, stop it for good, and say how to remove it (-y: do not ask)
    --erase   and delete your chats and all else that it keeps on this computer
  version     Which version this is

vn login [code]        with a login code from the web app, else on a page in the browser
  --name N             what this computer is called in the account
  --server URL         the address of your own gateway
  --host-only          only to be controlled: your devices use this computer, and it none of them
  -y, --yes            do not ask, not even to leave another account
  --no-open            do not open a page, only say where it is

vn start
  --foreground         run it in this terminal, until Ctrl+C
  --gateway            run a gateway of your own here too, from now on; --no-gateway ends it
  --gateway-port N     its port, else 11480
  --gateway-url URL    where others reach it: an https address that leads to that port

It ends with 0 when it is done, 1 when that failed, 2 when the command is wrong, and 3 when status finds it not running.`;

/** In development the page comes from Vite, and an installed node may be running beside this one. */
const dev = process.argv.includes("--dev");
/** `VEYNODE_DEV=1`, `2` and so on: more of them side by side, one for each checkout, with ports and data of their own. */
const nth = dev ? Number(process.env.VEYNODE_DEV ?? 0) : 0;
const port = dev ? 11422 + 100 * nth : 11421;
const origins = (dev ? [5330 + nth] : [port]).flatMap((at) => [`http://127.0.0.1:${at}`, `http://localhost:${at}`]);
const root = process.env.VEYNODE_HOME ?? join(homedir(), ".veynode");
/** A folder of its own in there: the Veynode before this one keeps its data beside it, and knows the same variable. */
const home = join(root, dev ? `node-dev${nth || ""}` : "node");
const script = import.meta.path;

// What is on this computer is not asked through a proxy, which a shell may name for everything else.
const direct = process.env.no_proxy || process.env.NO_PROXY || "";
if (!/^\*$|127\.0\.0\.1/.test(direct))
  process.env.NO_PROXY = process.env.no_proxy = [direct, "127.0.0.1,localhost"].filter(Boolean).join();

/** Not for every command: this makes the folder. */
const findHere = (): Here => ({
  ...{ port, origin: origins[0]!, root, home, isFirst: !existsSync(home) },
  // Vite passes its page on to phones too, which could not know it.
  key: dev ? "" : linkKey(home),
  isUsual: process.env.VEYNODE_HOME === undefined && !dev,
  program: [...itself(script), ...(dev && !isInstalled ? ["--dev"] : [])],
});

async function run(here: Here, isBackground: boolean, heldBy?: string): Promise<void> {
  const { runNode } = await import("./main/node");
  await runNode({ ...here, dev, nth, origins, script, isBackground, heldBy });
}

/**
 * Answers with what to say, or with nothing while it goes on. Each loads only what it needs: the one that runs the
 * terminals lives for days, and is a quarter of the size of the node.
 */
async function answer({ name, words, options }: Command): Promise<string | undefined> {
  switch (name) {
    case "version":
      return version;
    case "help":
      return HELP;
    case "start": {
      const here = findHere();
      const said = await (await import("./main/commands")).start(here, options);
      if (said === undefined) await run(here, false);
      return said;
    }
    case "desktop": {
      const here = findHere();
      return await (await import("./main/commands")).desktop(here, () => run(here, false));
    }
    // The system starts it when a notification was pressed.
    case "notice":
      return void (await (await import("./main/commands")).openNotice(findHere(), words[0] ?? ""));
    // Eight that are not for a person. What the system starts, or `vn start` where that cannot:
    case "run": {
      const here = findHere();
      const { cutLog, logOf, sayWhen, shellEnvironment } = await import("./main/background");
      cutLog(logOf(home));
      sayWhen(logOf(home));
      const heldBy = await (await import("./main/access")).throughHolder(root, here.program, process.argv.slice(2));
      Object.assign(process.env, await shellEnvironment(here.program));
      return void (await run(here, true, heldBy));
    }
    // What Windows starts instead, which looks after that one.
    case "keep": {
      const { logOf, sayWhen } = await import("./main/background");
      sayWhen(logOf(home));
      await (await import("./main/service")).keepRunning([...findHere().program, "run"]);
      return process.exit();
    }
    // What the shell that started it has set. It is between two marks, as that may say something too.
    case "environment":
      return void process.stdout.write(`${words[0]}${JSON.stringify(process.env)}${words[0]}`);
    // Both go on when the node restarts. `words[0]`: where they and it meet.
    case "terminals":
      return (await import("./bench/terminal-host")).hostTerminals(words[0]!) as undefined;
    case "agents":
      return (await import("./acp/agent-host")).hostAgents(words[0]!) as undefined;
    // `words`: the program that it stands in for, and what that is given.
    case "codex":
      return process.exit(await (await import("./acp/codex-line")).lineToCodex(words));
    // `words`: the program it becomes.
    case "alone":
      return (await import("./main/alone")).becomeAlone(words);
    // `words`: the version that takes the place of this one, and whether the window was open.
    case "replace": {
      const { logOf, sayWhen } = await import("./main/background");
      sayWhen(logOf(home));
      await (await import("./main/updater")).replace(findHere(), words[0]!, words[1] === "window");
      return process.exit();
    }
    default:
      return await (await import("./main/commands")).COMMANDS[name](findHere(), { words, options });
  }
}

try {
  const said = await answer(readCommand(process.argv.slice(2).filter((word) => word !== "--dev")));
  if (said !== undefined) {
    console.log(said);
    process.exit();
  }
  // It goes on running. One stray error must not end the agents and terminals of everybody else.
  for (const event of ["uncaughtException", "unhandledRejection"])
    process.on(event, (error: unknown) => console.error(error));
} catch (error) {
  const isUsage = error instanceof Usage;
  console.error(isUsage ? `${error.message}\nSee: vn help` : error instanceof Error ? error.message : error);
  process.exit(isUsage ? 2 : 1);
}
