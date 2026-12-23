import { homedir } from "node:os";
import { join } from "node:path";

import { version } from "../package.json";
import { linkKey, runningNode } from "./store/link-key";

const HELP = `vn                 starts Veynode on this computer, until Ctrl+C
vn desktop         the same in a window of its own, for which it gets Electron the first time
vn login           signs this computer in, so that your browsers can ask to control it from anywhere
vn allow <number>  lets the browser in that shows this number
vn join <code>     connects this computer to the one that made the code
vn --version       says which version this is`;

const [command, ...words] = process.argv.slice(2).filter((word) => word !== "--dev");
/** A number may be typed as it is shown, with a space in it. */
const word = words.join("");
/** In development the page comes from Vite, and an installed node may be running beside this one. */
const dev = process.argv.includes("--dev");
/** `VEYNODE_DEV=1`, `2` and so on: more of them side by side, one for each checkout, with ports and data of their own. */
const nth = dev ? Number(process.env.VEYNODE_DEV ?? 0) : 0;
const port = dev ? 11422 + 100 * nth : 11421;
const origins = (dev ? [5330 + nth] : [port]).flatMap((at) => [`http://127.0.0.1:${at}`, `http://localhost:${at}`]);
const root = process.env.VEYNODE_HOME ?? join(homedir(), ".veynode");
/** A folder of its own in there: the Veynode before this one keeps its data beside it, and knows the same variable. */
const home = join(root, dev ? `node-dev${nth || ""}` : "node");

// What is on this computer is not asked through a proxy, which a shell may name for everything else.
const direct = process.env.no_proxy || process.env.NO_PROXY || "";
if (!/^\*$|127\.0\.0\.1/.test(direct))
  process.env.NO_PROXY = process.env.no_proxy = [direct, "127.0.0.1,localhost"].filter(Boolean).join();

function end(text: string, code: number): never {
  console[code === 0 ? "log" : "error"](text);
  process.exit(code);
}

// Each loads only what it needs: what runs the terminals lives for days, and is a quarter of the size of the node.
if (command === "terminals") {
  // The node starts it. `word`: where the two meet.
  const { hostTerminals } = await import("./bench/terminal-host");
  hostTerminals(words[0]!);
} else if (command === "login" || (word !== "" && (command === "allow" || command === "join"))) {
  const { askNode, login } = await import("./main/ask-node");
  const done = async () => {
    const ask = await askNode(port, origins[0]!, dev ? "" : linkKey(home));
    if (command === "login") return await login(ask);
    if (command === "join") return `Added ${(await ask("computer/join", { code: word })).name}`;
    await ask("browser/answer", { number: word, allow: true });
    return "It may control this computer now";
  };
  await done().then(
    (text) => end(text, 0),
    (error: Error) => end(error.message, 1),
  );
} else if (command === undefined || command === "desktop") {
  const isWindow = command === "desktop";
  const isThere = isWindow && (await runningNode(port, origins[0]!, dev ? "" : linkKey(home))) !== undefined;
  if (!isThere) {
    const { runNode } = await import("./main/node");
    const options = { dev, nth, port, origins, root, home, script: import.meta.path, isWindow };
    await runNode(options).catch((error: Error) =>
      end(`Veynode cannot start: ${dev ? Bun.inspect(error) : error.message}`, 1),
    );
  }
  if (isWindow) {
    const [{ askNode }, { openDesktop }] = await Promise.all([import("./main/ask-node"), import("./main/desktop")]);
    await askNode(port, origins[0]!, dev ? "" : linkKey(home))
      .then(openDesktop)
      .then(() => isThere && process.exit(0))
      // The node that has just started here goes on without a window.
      .catch((error: Error) => (isThere ? end(error.message, 1) : console.error(error.message)));
  }
} else if (/^(-v|--version|version)$/.test(command)) end(version, 0);
else if (/^(-h|--help|help)$/.test(command)) end(HELP, 0);
else end(command === "join" || command === "allow" ? HELP : `There is no "vn ${command}"\n\n${HELP}`, 2);
// It has started. From here on an error that nobody caught is about one thing, and does not end all the others: they
// are the agents and the shells of this computer.
for (const event of ["uncaughtException", "unhandledRejection"]) process.on(event, (error) => console.error(error));
