import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import { find, isWindows, quoted } from "../programs";
import { removeFolder } from "../store/held";

const LOOK_MS = 200;

/**
 * Hears which page a program opens in the browser of this computer, whoever wrote it: the person may be at another
 * device, and needs its address there. Before the system's own `open` it finds one of ours, which writes the address
 * down and then does the same, if it `opens`. Windows has no such program between: there `env` is empty.
 */
export function catchPages(path: string | undefined, onPage: (url: string) => void, opens = true) {
  if (isWindows) return { env: {}, stop: () => {} };
  const folder = mkdtempSync(join(tmpdir(), "veynode-pages-"));
  const pages = join(folder, "pages");
  for (const name of ["open", "xdg-open"]) {
    const real = opens && find(name);
    const file = join(folder, name);
    const write = `for a; do case "$a" in http://*|https://*) printf '%s\\n' "$a" >> ${quoted(pages, false)};; esac; done`;
    // Without a browser, as on a server, the address is all there is to do: it did open somewhere.
    writeFileSync(file, `#!/bin/sh\n${write}\n${real ? `exec ${quoted(real, false)} "$@"` : "exit 0"}\n`);
    chmodSync(file, 0o755);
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
      ...(process.platform === "linux" && !process.env.BROWSER && { BROWSER: join(folder, "xdg-open") }),
    },
    stop: () => {
      clearInterval(timer);
      void removeFolder(folder).catch(() => {});
    },
  };
}
