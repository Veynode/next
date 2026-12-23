import { homedir } from "node:os";
import { join } from "node:path";

import { version } from "../package.json";
import { linkKey } from "./store/link-key";

const HELP = `vn               starts Veynode on this computer, until Ctrl+C
vn join <code>   connects this computer to the one that made the code
vn --version     says which version this is`;

const [command, code = ""] = process.argv.slice(2).filter((word) => word !== "--dev");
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
  // The node starts it. `code`: where the two meet.
  const { hostTerminals } = await import("./bench/terminal-host");
  hostTerminals(code);
} else if (command === "join" && code !== "") {
  const { join: joinComputer } = await import("./main/join");
  await joinComputer(port, origins[0]!, dev ? "" : linkKey(home), code).then(
    (name) => end(`Added ${name}`, 0),
    (error: Error) => end(error.message, 1),
  );
} else if (command === undefined) {
  const { runNode } = await import("./main/node");
  await runNode({ dev, nth, port, origins, root, home, script: import.meta.path }).catch((error: Error) =>
    end(`Veynode cannot start: ${dev ? Bun.inspect(error) : error.message}`, 1),
  );
} else if (/^(-v|--version|version)$/.test(command)) end(version, 0);
else if (/^(-h|--help|help)$/.test(command)) end(HELP, 0);
else end(command === "join" ? HELP : `There is no "vn ${command}"\n\n${HELP}`, 2);
// It has started. From here on an error that nobody caught is about one thing, and does not end all the others: they
// are the agents and the shells of this computer.
for (const event of ["uncaughtException", "unhandledRejection"]) process.on(event, (error) => console.error(error));
