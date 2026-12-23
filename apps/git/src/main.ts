import { serveStdio } from "@modelcontextprotocol/server/stdio";

import { Folders } from "./server/folders";
import { gitServer } from "./server/tools";

// In Veynode's compiled program this makes it run the script it is given. What Git starts must not inherit it.
delete process.env.BUN_BE_BUN;

const folders = new Folders();
const read = (file: string) => Bun.file(new URL(file, import.meta.url)).text();
serveStdio(() => gitServer(folders, read));

// Its client is gone, and it with it. First it ends what it is changing: half of a commit would stay behind.
const end = () => void folders.settled().then(() => process.exit(0));
process.stdin.on("end", end);
process.on("SIGTERM", end);
