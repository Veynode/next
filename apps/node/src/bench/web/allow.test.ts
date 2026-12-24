import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { allowing } from "./allow";

/** Runs a command in a shell where `sudo` says what it was asked for, or writes it for `tee`. */
async function run(command: string): Promise<string> {
  const folder = mkdtempSync(join(tmpdir(), "veynode-allow-"));
  try {
    const said = join(folder, "said");
    writeFileSync(join(folder, "sudo"), `#!/bin/sh\necho "$*" >> "${said}"\n[ "$1" != tee ] || cat >> "${said}"\n`, {
      mode: 0o755,
    });
    const env = { ...process.env, PATH: `${folder}:${process.env.PATH}` };
    await Bun.spawn(["sh", "-c", command], { env }).exited;
    return readFileSync(said, "utf8");
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test.skipIf(process.platform === "win32")(
  "the rule holds for each version of the browser, and for no other program",
  async () => {
    expect(await run(allowing("/home/ada/.veynode/electron/45.8.2/electron", 1000, true))).toBe(
      `tee /etc/apparmor.d/veynode-browser-1000
abi <abi/4.0>,
profile veynode-browser-1000 /home/ada/.veynode/electron/*/electron flags=(unconfined) {
  userns,
}
apparmor_parser -r /etc/apparmor.d/veynode-browser-1000
`,
    );
  },
);

test.skipIf(process.platform === "win32")(
  "a folder that a rule would read as something else is none for a rule",
  async () => {
    const helper = "/home/a b's {x}/electron/1.0/chrome-sandbox";
    expect(await run(allowing("/home/a b's {x}/electron/1.0/electron", 1000, true))).toBe(
      `chown root ${helper}\nchmod 4755 ${helper}\n`,
    );
  },
);
