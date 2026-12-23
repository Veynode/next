import { serveStdio } from "@modelcontextprotocol/server/stdio";

import { endOurs } from "./server/command";
import { Folders } from "./server/folders";
import { gitServer } from "./server/tools";

// In Veynode's compiled program this makes it run the script it is given. What Git starts must not inherit it.
delete process.env.BUN_BE_BUN;

const folders = new Folders();
const read = (file: string) => Bun.file(new URL(file, import.meta.url)).text();
serveStdio(() => gitServer(folders, read));

/** It is ended with force 4 s after its client is gone. A commit whose hooks take longer than this is not made. */
const PATIENCE_MS = 2500;
let isEnding = false;

// Its client is gone, and it with it. First it ends what it is changing: half of a commit would stay behind.
function end(): void {
  if (isEnding) return;
  isEnding = true;
  void folders.settled().then(() => process.exit(0));
  setTimeout(endOurs, PATIENCE_MS);
}
process.stdin.on("end", end);
process.on("SIGTERM", end);
