import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** What System Settings calls each, and its folder in Veynode's. */
const HOLDERS = {
  computerUse: { name: "Veynode Computer Use", at: "computer-use" },
  access: { name: "Veynode", at: "access" },
  notices: { name: "Veynode", at: "notices" },
} as const;
type Kind = keyof typeof HOLDERS;

const programOf = (kind: Kind) => {
  const { name } = HOLDERS[kind];
  return join(`${name}.app`, "Contents", "MacOS", name);
};

/**
 * A program that holds permissions of macOS for those that are started through it: `computerUse` for the ones that see
 * and control this computer, `access` for the node, the agents and the terminals. `notices` shows the notifications. macOS knows it by its bytes, so it lives in `home`, outside every version of Veynode, and an update leaves
 * it as it is: only one with a higher revision takes its place, and then the person has to allow it again. `brought`: the
 * folder of the one that came with this version. Undefined where there is none.
 */
export function placeHolder(brought: string, home: string, kind: Kind): string | undefined {
  const { name, at } = HOLDERS[kind];
  const folder = join(home, at);
  const offered = revisionOf(brought, kind);
  if (offered > revisionOf(folder, kind)) {
    const app = join(folder, `${name}.app`);
    const coming = join(folder, `coming-${process.pid}`);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    cpSync(join(brought, `${name}.app`), coming, { recursive: true });
    rmSync(app, { recursive: true, force: true });
    renameSync(coming, app);
    writeFileSync(join(folder, "revision"), `${offered}\n`);
  }
  const program = join(folder, programOf(kind));
  return existsSync(program) ? program : undefined;
}

/** 0: there is none. */
function revisionOf(folder: string, kind: Kind): number {
  if (!existsSync(join(folder, programOf(kind)))) return 0;
  try {
    return Number(readFileSync(join(folder, "revision"), "utf8")) || 0;
  } catch {
    return 0;
  }
}
