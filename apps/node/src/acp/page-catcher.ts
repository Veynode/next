import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import { find, isWindows, quoted } from "../programs";
import { removeFolder } from "../store/held";

const LOOK_MS = 200;

/** What opens a page: the first two for each program, the others for a script of some program's own on a Linux desktop. */
const ALWAYS = ["open", "xdg-open"];
const DESKTOPS = ["gio", "gnome-open", "exo-open", "kde-open", "kde-open5", "kde-open6"];

type Env = Record<string, string | undefined>;

/**
 * Hears which page a program opens in the browser of this computer, whoever wrote it: the person may be at another
 * device, and needs its address there. Before the system's own `open` it finds one of ours, which writes the address
 * down and then does the same, if it `opens`. Windows has no such program between: there `env` is empty. `from`: what
 * the program would have without that.
 */
export function catchPages({ PATH: path, BROWSER: browser }: Env, onPage: (url: string) => void, opens = true) {
  if (isWindows) return { env: {}, stop: () => {} };
  const isLinux = process.platform === "linux";
  const folder = mkdtempSync(join(tmpdir(), "veynode-pages-"));
  const pages = join(folder, "pages");
  const word = (text: string) => quoted(text, false);
  // The system's own must not come back to ours: on a Linux without a desktop it takes what BROWSER says.
  const asBefore = [
    path === undefined ? "" : `export PATH=${word(path)}`,
    browser === undefined ? "unset BROWSER" : `export BROWSER=${word(browser)}`,
  ].join("\n");
  const write = `is=; for a; do case "$a" in http://*|https://*) is=1; printf '%s\\n' "$a" >> ${word(pages)};; esac; done`;
  for (const name of [...ALWAYS, ...(isLinux ? DESKTOPS : [])]) {
    const real = find(name);
    if (!real && !ALWAYS.includes(name)) continue;
    // Without the system's own there may still be the person's, as in WSL. A browser is not to end with the program that
    // opens it, nor to hold its output open.
    const opener = real ?? browser;
    const open = opener ? `exec $(command -v setsid) ${word(opener)} "$@" >/dev/null 2>&1` : "exit 0";
    const other = real ? `exec ${word(real)} "$@"` : "exit 0";
    // Without a browser, as on a server, the address is all there is to do: it did open somewhere.
    const text = `#!/bin/sh\n${write}\n${asBefore}\n[ -z "$is" ] && ${other}\n${opens ? open : "exit 0"}\n`;
    writeFileSync(join(folder, name), text, { mode: 0o755 });
  }
  let told = 0;
  const look = () => {
    if (!existsSync(pages)) return;
    const all = readFileSync(pages, "utf8").split("\n").slice(0, -1);
    for (const url of all.slice(told)) if (URL.canParse(url)) onPage(url);
    told = all.length;
  };
  const timer = setInterval(look, LOOK_MS);
  return {
    env: {
      PATH: [folder, path].filter(Boolean).join(delimiter),
      // Many look here first on Linux.
      ...(isLinux && { BROWSER: join(folder, "xdg-open") }),
    },
    stop: () => {
      clearInterval(timer);
      void removeFolder(folder).catch(() => {});
    },
  };
}
