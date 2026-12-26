/**
 * The version of what is the same in most releases: Bun with the start of `runtime.ts`, and the programs that
 * `bring-programs.ts` puts beside it. It is the sum of all they are made from, so another one comes by itself with the
 * first change to any of that, and what npm has under it needs no building.
 */
import { join, relative, resolve } from "node:path";

import { scripts } from "../apps/node/package.json";
import lock from "../bun.lock";

const ROOT = resolve(import.meta.dir, "..");
/** Raise it for what the sum does not see: another Zig in release.yml, or a certificate for the Mac's programs. */
const REVISION = 1;
/** What only these systems have. All else counts for each of them. */
const ONLY: Record<string, string[]> = {
  "build-displays": ["darwin"],
  "build-holder": ["darwin"],
  "build-mac-apps": ["darwin"],
  "build-mac-icon": ["darwin"],
  "build-notices": ["darwin"],
  "build-permission-guide": ["darwin"],
  "build-screen-relay": ["darwin", "win32"],
  "build-window-keys": ["linux", "win32"],
};
/** Their licences go along, and the packages have their programs in them. */
const PROGRAMS = /^(agent-desktop|agent-browser|@agent-browser\/.*)$/;

/** The scripts it is made by, without their comments. */
async function sources(): Promise<[name: string, code: string][]> {
  const entrypoints = ["runtime", "bring-programs"].map((name) => join(import.meta.dir, `${name}.ts`));
  const { metafile } = await Bun.build({ entrypoints, target: "bun", packages: "external", metafile: true });
  const transpiler = new Bun.Transpiler({ loader: "ts", target: "bun", minifyWhitespace: true });
  const files = Object.keys(metafile!.inputs).map((file) => relative(ROOT, resolve(file)).replaceAll("\\", "/"));
  return await Promise.all(
    files
      .filter((file) => file.startsWith("scripts/"))
      .toSorted()
      .map(async (file): Promise<[string, string]> => [
        file.replace(/^scripts\/|\.ts$/g, ""),
        transpiler.transformSync(await Bun.file(join(ROOT, file)).text()),
      ]),
  );
}

const made = sources();

/** `kind`: of computer, such as `linux-x64`. npm takes it for a version before the first, which nobody gets by itself. */
export async function runtimeVersion(kind: string): Promise<string> {
  const [system = ""] = kind.split("-");
  const from = [
    ...[REVISION, kind, Bun.version, scripts["build:runtime"]],
    (await made).filter(([name]) => ONLY[name]?.includes(system) ?? true),
    Object.entries(lock.packages as Record<string, unknown>).filter(([name]) => PROGRAMS.test(name)),
  ];
  const sum = new Bun.CryptoHasher("sha256").update(JSON.stringify(from)).digest("hex");
  return `0.0.0-runtime.s${sum.slice(0, 12)}`;
}
