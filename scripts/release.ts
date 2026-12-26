/**
 * What `npm install -g @veynode/cli`, and install.sh and install.ps1 of apps/web/hosted, bring. .github/workflows/release.yml runs all of it
 * by hand; RELEASES.md says how. The version is the one in apps/node/package.json.
 *
 * It is in packages of three kinds:
 * - `@veynode/cli` has the code, one for all systems, and names the runtime that it needs;
 * - `@veynode/cli-<kind>@0.0.0-runtime.<sum>` is that runtime: Bun, and the programs that are not ours or rarely change.
 *   Its version is the sum of what it is made from (runtime-version.ts), so most releases take one that npm has;
 * - `@veynode/cli-<kind>@<version>` has both in it, for the updates and installers of versions up to 0.2.1, which know no
 *   other. Only versions up to `LAST_WITH_BOTH` have them, put together from the other two, and nobody waits for them.
 *
 *     bun scripts/release.ts missing   says for which kinds of computer npm lacks the runtime
 *     bun scripts/release.ts runtime [kind …]   packs it for these into dist, or for all. The Mac's needs a Mac with Apple
 *                                      silicon, the others that or Linux, with Zig
 *     bun scripts/release.ts whole [kind …]   packs all else, with the runtimes in dist, and with npm's where there is none
 *     bun scripts/release.ts try       installs that on this computer as people will, starts it, asks for its page, and has it
 *                                      update itself to one with a higher number
 *     bun scripts/release.ts programs  gives npm what is new of the second kind, and the third where there is one
 *     bun scripts/release.ts publish latest | next | beta   once npm gives the runtimes, sends the package that names them,
 *                                      under that name: then the version is out
 *
 * The last two on GitHub only, so that npm can say which commit and which run a version comes from.
 *
 * `VEYNODE_SIGN_IDENTITY` is the "Developer ID Application" certificate for the Mac's programs. They work without one
 * too, as neither npm nor install.sh has macOS ask who made them. Never use another kind: it has its owner's mail address
 * in it, for everybody to read.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { $ } from "bun";

import { version } from "../apps/node/package.json";
import { tidyAway } from "../apps/node/src/store/held";
import { download } from "./download";
import { notices } from "./notices";
import { runtimeVersion } from "./runtime-version";
import { partsOfEngine, sbom } from "./sbom";

const ROOT = resolve(import.meta.dir, "..");
const NODE = join(ROOT, "apps/node");
const OUT = join(ROOT, "dist");
const NAME = "@veynode/cli";
const LICENCE = "AGPL-3.0-only";
/** By the names npm has for them, and for what Bun compiles. The Mac's is last: development uses what is left in dist. */
const KINDS = {
  "linux-x64": "bun-linux-x64-baseline",
  "linux-arm64": "bun-linux-arm64",
  "win32-x64": "bun-windows-x64-baseline",
  "win32-arm64": "bun-windows-arm64",
  "darwin-arm64": "",
};
/**
 * The way out of versions up to 0.2.1. To those a later version is not there for their computer: they stay as they are,
 * without an error, until somebody installs anew.
 */
const LAST_WITH_BOTH = "0.2.5";
const hasBoth = Bun.semver.order(version, LAST_WITH_BOTH) <= 0;
/** What `build:runtime` makes. */
const PARTS = [
  "veynode",
  "veynode.exe",
  "computer",
  "browser",
  "displays",
  "mac-apps",
  "window-keys",
  "window-keys.exe",
  "holder",
  "screen-relay",
  "icon.icns",
];

/** What it is built from. Only of GitHub's: a commit of another copy is not there for others to look at. */
const COMMIT = process.env.GITHUB_SHA;

/** What `try` updates to: the same code by this name, which is in no release. */
const NEXT = "999.0.0";
const UPDATED_MS = 3 * 60_000;
/** More than npm takes from showing a package to giving its file. */
const GIVEN_MS = 20 * 60_000;
/** More than what puts it in place waits to see whether it goes on: see updater.ts. */
const STAYS_MS = 10_000;

const isWindows = process.platform === "win32";

const nameOf = (kind?: string) => (kind === undefined ? NAME : `${NAME}-${kind}`);
/** `its`: the version, where it is not the one that is released. */
const archive = (kind?: string, its = version) => join(OUT, `${nameOf(kind).slice(1).replace("/", "-")}-${its}.tgz`);
const sha256 = async (file: string) =>
  new Bun.CryptoHasher("sha256").update(await Bun.file(file).bytes()).digest("hex");
/** What npm knows its content by. */
const integrityOf = async (file: string) =>
  `sha512-${new Bun.CryptoHasher("sha512").update(await Bun.file(file).bytes()).digest("base64")}`;

function asked(): string[] {
  const kinds = process.argv.slice(3);
  if (kinds.some((kind) => !(kind in KINDS))) throw new Error(`Which of ${Object.keys(KINDS).join(", ")}?`);
  return kinds.length > 0 ? kinds : Object.keys(KINDS);
}

async function missing(): Promise<void> {
  const kinds = Object.keys(KINDS);
  const there = await Promise.all(kinds.map(async (kind) => shownAs(kind, await runtimeVersion(kind))));
  console.log(kinds.filter((_, at) => !there[at]).join(" "));
}

async function runtime(): Promise<void> {
  const kinds = asked();
  rmSync(OUT, { recursive: true, force: true });
  const { text, parts } = await notices("programs");
  const packing: Promise<void>[] = [];
  for (const kind of kinds) {
    console.log(`${kind} …`);
    for (const part of PARTS) rmSync(join(NODE, "dist", part), { recursive: true, force: true });
    const VEYNODE_TARGET = KINDS[kind as keyof typeof KINDS];
    await $`bun run build:runtime`
      .cwd(NODE)
      .env({ ...process.env, VEYNODE_TARGET })
      .quiet();
    const folder = join(OUT, `runtime-${kind}`);
    mkdirSync(folder, { recursive: true });
    for (const part of PARTS)
      if (existsSync(join(NODE, "dist", part)))
        cpSync(join(NODE, "dist", part), join(folder, part), { recursive: true });
    // For the engine of the desktop, which has x264 in it.
    if (existsSync(join(folder, "screen-relay"))) cpSync(join(ROOT, "LICENSE-GPL"), join(folder, "LICENSE-GPL"));
    if (kind.startsWith("darwin-")) {
      const signature = (await $`codesign -dvv ${join(folder, "veynode")}`.quiet()).stderr;
      if (signature.includes("Authority=") && !signature.includes("Authority=Developer ID Application"))
        throw new Error("It is signed with a certificate that has its owner's mail address in it");
    }
    await Bun.write(join(folder, "THIRD_PARTY_NOTICES.txt"), text);
    const sources = join(folder, "screen-relay/licenses/SOURCES");
    const engine = existsSync(sources) ? partsOfEngine(await Bun.file(sources).text()) : [];
    const its = await runtimeVersion(kind);
    const about = { name: nameOf(kind), version: its, licence: LICENCE, commit: COMMIT };
    await Bun.write(join(folder, "sbom.cdx.json"), sbom(about, [...parts, ...engine]));
    // It takes as long as the build and needs one processor, so the next one is built meanwhile.
    packing.push(pack(folder, kind, its, { ...aboutKind(kind), runtime: its }));
  }
  await Promise.all(packing);
}

const aboutKind = (kind: string) => {
  const [os, cpu] = kind.split("-");
  return {
    description: `Veynode for ${kind}. Install ${NAME}, which brings it`,
    os: [os],
    cpu: [cpu],
    ...(os === "linux" && { libc: ["glibc"] }),
  };
};

/** With only some of them it is for trying those. */
async function whole(): Promise<void> {
  const kinds = asked();
  mkdirSync(OUT, { recursive: true });
  const cli = join(OUT, "cli");
  const code = join(cli, "code");
  const build = async () => {
    await Promise.all([
      $`bun run --cwd ../web build`.cwd(NODE).quiet(),
      $`bun run --cwd ../git build`.cwd(NODE).quiet(),
    ]);
    await $`bun ../../scripts/build-code.ts ${code}`
      .cwd(NODE)
      .env({ ...process.env, ...(COMMIT && { VEYNODE_BUILD_COMMIT: COMMIT }) })
      .quiet();
    const { text, parts } = await notices("code");
    await Bun.write(join(code, "THIRD_PARTY_NOTICES.txt"), text);
    await Bun.write(
      join(code, "sbom.cdx.json"),
      sbom({ name: NAME, version, licence: LICENCE, commit: COMMIT }, parts),
    );
  };
  await Promise.all([build(), ...kinds.map(getRuntime)]);
  const said: Record<string, string> = { version };
  await Promise.all(
    kinds.map(async (kind) => {
      const its = await runtimeVersion(kind);
      said[`runtime-${kind}`] = its;
      said[`sum-${kind}`] = await sha256(archive(kind, its));
      if (!hasBoth) return;
      const both = join(OUT, `both-${kind}`);
      rmSync(both, { recursive: true, force: true });
      mkdirSync(both);
      await $`tar -xzf ${archive(kind, its)} -C ${both} --strip-components 1`;
      cpSync(code, join(both, "code"), { recursive: true });
      await pack(both, kind, version, { ...aboutKind(kind), runtime: its });
      said[kind] = await sha256(archive(kind));
    }),
  );
  await $`bun build scripts/vn.ts --target node --outfile ${join(cli, "vn.js")}`.cwd(ROOT).quiet();
  cpSync(join(ROOT, "README.md"), join(cli, "README.md"));
  await pack(cli, undefined, version, {
    description: "One interface for the coding agents, terminals and desktops on all your computers",
    // What npm's search goes by. The packages for each system have none: nobody is to install those.
    keywords: [
      ...["claude-code", "codex", "opencode", "coding-agent", "ai-agents", "agent-client-protocol", "mcp", "mcp-apps"],
      ...["remote-desktop", "remote-control", "terminal", "self-hosted", "cli"],
    ],
    type: "module",
    bin: { vn: "vn.js" },
    optionalDependencies: Object.fromEntries(kinds.map((kind) => [nameOf(kind), said[`runtime-${kind}`]])),
    // For the updates, and for install.sh and install.ps1: the runtime with its SHA-256, and by the name of its kind alone
    // that of the package with both, for those of before.
    vn: said,
  });
}

/** The one of npm, unless it is in dist: it was packed once, and another build of the same would be another file. */
async function getRuntime(kind: string): Promise<void> {
  const its = await runtimeVersion(kind);
  if (existsSync(archive(kind, its))) return;
  const sum = await shownAs(kind, its);
  if (!sum) throw new Error(`Neither dist nor npm has ${nameOf(kind)}@${its}: bun scripts/release.ts runtime ${kind}`);
  // Where the release before this one has only just sent it.
  for (const until = Date.now() + GIVEN_MS; !(await isGiven(kind, its)) && Date.now() < until;) await Bun.sleep(3000);
  await Bun.write(archive(kind, its), await download(`https://registry.npmjs.org/${fileOf(kind, its)}?${Date.now()}`));
  if ((await integrityOf(archive(kind, its))) !== sum)
    throw new Error(`What came of ${nameOf(kind)}@${its} is not what npm says`);
  console.log(`${kind}: npm has its runtime, ${its}`);
}

async function pack(folder: string, kind: string | undefined, its: string, more: object): Promise<void> {
  for (const file of ["LICENSE", "NOTICE"]) cpSync(join(ROOT, file), join(folder, file));
  const about = {
    ...{ name: nameOf(kind), version: its, license: LICENCE },
    homepage: "https://veynode.com/",
    // As GitHub writes it: npm compares it to where a release comes from, letter by letter.
    repository: { type: "git", url: "git+https://github.com/Veynode/veynode.git" },
    // The name npm has for it.
    ...(COMMIT && { gitHead: COMMIT }),
    ...more,
  };
  await Bun.write(join(folder, "package.json"), `${JSON.stringify(about, null, 2)}\n`);
  // What is out cannot be taken back, and a compiler puts paths into what it makes.
  const told = await $`grep -rlF ${ROOT} ${folder}`.nothrow().text();
  if (told) throw new Error(`The folder of whoever built it is in:\n${told}`);
  await $`npm pack --pack-destination ${OUT}`.cwd(folder).quiet();
}

/** npm's registry, with only what is in dist. `latest`: the version that has this name. */
async function registry({ pathname, origin }: URL, latest: string): Promise<Response> {
  // As it calls them, without the scope.
  if (pathname.endsWith(".tgz")) return new Response(Bun.file(join(OUT, `veynode-${pathname.split("/").at(-1)}`)));
  const [, kind, which] = /^\/@veynode(?:\/|%2f)cli(?:-(\w+-\w+))?(?:\/(.*))?$/i.exec(pathname) ?? [];
  if (!pathname.toLowerCase().startsWith("/@veynode")) return new Response(null, { status: 404 });
  const versions: Record<string, object> = {};
  for (const its of [version, NEXT, ...(kind === undefined ? [] : [await runtimeVersion(kind)])]) {
    const file = archive(kind, its);
    if (!existsSync(file)) continue;
    const about = await $`tar xzOf ${file} package/package.json`.json();
    versions[its] = {
      ...about,
      dist: { tarball: `${origin}/${fileOf(kind, its)}`, integrity: await integrityOf(file) },
    };
  }
  const one = versions[which === "latest" ? latest : (which ?? "")];
  if (which !== undefined) return one ? Response.json(one) : new Response(null, { status: 404 });
  return Response.json({ name: nameOf(kind), "dist-tags": { latest }, versions });
}

/** Where npm has a package's file. */
const fileOf = (kind: string | undefined, its: string) =>
  `${nameOf(kind)}/-/${basename(archive(kind, its)).slice("veynode-".length)}`;

/** Packs `NEXT`, with the runtime that the version has too. */
async function packNext(): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "veynode-next-"));
  // That of Windows: Git brings another one, which takes C: for the name of a computer.
  const tar = isWindows ? `${process.env.SystemRoot}/System32/tar.exe` : "tar";
  await $`${tar} -xzf ${archive()} -C ${folder} --strip-components 1`;
  let isSaid = false;
  for (const name of [
    "package.json",
    ...readdirSync(join(folder, "code"))
      .filter((file) => file.endsWith(".js"))
      .map((file) => `code/${file}`),
  ]) {
    const text = await Bun.file(join(folder, name)).text();
    if (!text.includes(`"${version}"`)) continue;
    await Bun.write(join(folder, name), text.replaceAll(`"${version}"`, `"${NEXT}"`));
    isSaid ||= name !== "package.json";
  }
  if (!isSaid) throw new Error("The code does not say its version any more");
  await $`npm pack --pack-destination ${OUT}`.cwd(folder).quiet();
  rmSync(folder, { recursive: true });
}

/** As the button of the page does it. */
async function updateItself(vn: string, env: Record<string, string | undefined>): Promise<void> {
  // Not above: `missing` runs without what they need.
  const { askNode } = await import("../apps/node/src/main/ask-node");
  const { linkKey, runningNode } = await import("../apps/node/src/store/link-key");
  await $`${vn} start`.env(env).quiet();
  const [port, home] = [11421, join(env.VEYNODE_HOME!, "node")];
  const origin = `http://127.0.0.1:${port}`;
  const key = linkKey(home);
  const here = { port, origin, key, home, root: env.VEYNODE_HOME!, isFirst: false, isUsual: false, program: [] };
  const log = join(home, "veynode.log");
  // It ends before it can answer, or answers first.
  let why = "";
  await askNode(here)("update/now", { anyway: true }).catch((error: unknown) => (why = String(error)));
  for (const until = Date.now() + UPDATED_MS; ; await Bun.sleep(500)) {
    if ((await runningNode(port, origin, key))?.version === NEXT) break;
    if (Date.now() > until) throw new Error(`${vn} did not update itself: ${why}\n${await Bun.file(log).text()}`);
  }
  // Until then it would be taken back, were it to end.
  await Bun.sleep(STAYS_MS);
  const said = (await $`${vn} --version`.env(env).text()).trim();
  if (said !== NEXT) throw new Error(`After its update ${vn} says ${said}:\n${await Bun.file(log).text()}`);
  await $`${vn} stop`.env(env).quiet();
  console.log(`${vn} updates itself`);
}

/** Nothing of this computer's own is touched, but the port has to be free. On Windows the folder stays in the PATH. */
async function tryIt(): Promise<void> {
  // Windows may name that folder in short, RUNNER~1, and the program would not know its own place by that.
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), "veynode-try-")));
  let latest = version;
  const answer = (request: Request) => registry(new URL(request.url), latest);
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, idleTimeout: 120, fetch: answer });
  const from = `http://127.0.0.1:${server.port}`;
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    VEYNODE_HOME: join(home, ".veynode"),
    VEYNODE_REGISTRY: from,
    // It is started below, in sight.
    VEYNODE_NO_START: "1",
  };
  try {
    await $`npm install --global --prefix ${home}/npm --registry ${from} ${NAME}`.env(env).quiet();
    const script = `${ROOT}/apps/web/hosted/install`;
    if (isWindows) await $`powershell -NoProfile -ExecutionPolicy Bypass -File ${script}.ps1`.env(env);
    else await $`sh ${script}.sh`.env(env);
    const installed = isWindows
      ? [`${home}/npm/vn.cmd`, `${home}/.veynode/program/current/vn.exe`]
      : [`${home}/npm/bin/vn`, `${home}/.local/bin/vn`];
    for (const vn of installed) {
      const said = (await $`${vn} --version`.env(env).text()).trim();
      if (said !== version) throw new Error(`${vn} says ${said}`);
      const node = Bun.spawn([vn, "start", "--foreground"], { env, stdout: "pipe" });
      const { value } = await node.stdout.getReader().read();
      const page = new URL(/http\S+/.exec(new TextDecoder().decode(value))?.[0] ?? "", "http://nowhere");
      const text = await (await fetch(page)).text();
      const script = await fetch(new URL(/\/assets\/[\w-]+\.js/.exec(text)?.[0] ?? "/none.js", page));
      if (!script.ok) throw new Error(`${vn} shows no page`);
      // Windows can only kill it, and the way of `vn stop` has to work there.
      if (isWindows) await $`${vn} stop`.env(env).quiet();
      else node.kill();
      if ((await node.exited) !== 0) throw new Error(`${vn} did not end well`);
    }
    await packNext();
    latest = NEXT;
    for (const vn of installed) await updateItself(vn, env);
    // It was built on another system than it runs on, and is not started by the above.
    const engine = join(home, ".veynode/program", NEXT, `screen-relay/relay-engine${isWindows ? ".exe" : ""}`);
    if (process.platform !== "linux") {
      const its = isWindows ? "windows" : "macos";
      const { exitCode, stdout, stderr } = await $`${engine} --help`.env(env).nothrow().quiet();
      const said = stdout.toString() + stderr.toString();
      if (exitCode !== 0 || !said.includes(`Compiled backends: ${its}`))
        throw new Error(`The engine of the desktop does not start: ${exitCode} ${said}`);
      console.log("The engine of the desktop starts");
    }
    // Neither npm nor tar may have changed what is signed.
    if (process.platform === "darwin")
      for (const name of [
        "veynode",
        "displays",
        "mac-apps",
        "computer/agent-desktop",
        "browser/agent-browser",
        "screen-relay/relay-engine",
        "holder/Veynode Computer Use.app",
        "holder/access/Veynode.app",
        "holder/notices/Veynode.app",
      ])
        await $`codesign --verify --strict ${join(home, ".veynode/program", NEXT, name)}`.quiet();
  } finally {
    await server.stop(true);
    rmSync(archive(undefined, NEXT), { force: true });
    // Windows removes nothing that still runs, and what went wrong before is not to be lost for that.
    tidyAway(home);
  }
  console.log(`${version} works on ${process.platform}-${process.arch}`);
}

/**
 * What npm says a package's content is. Empty while it does not show the package. Asked for the one version: the list of
 * all, which `npm view` reads, comes out of a cache that is up to five minutes old.
 */
async function shownAs(kind: string | undefined, its: string): Promise<string> {
  try {
    const answer = await fetch(`https://registry.npmjs.org/${nameOf(kind).replace("/", "%2f")}/${its}`);
    return answer.ok ? (await answer.json()).dist.integrity : "";
  } catch {
    return "";
  }
}

/** Whether npm gives the file itself: it shows a package minutes before that. */
async function isGiven(kind: string, its: string): Promise<boolean> {
  // Its cache may keep a "not found", so each question is another one.
  return fetch(`https://registry.npmjs.org/${fileOf(kind, its)}?${Date.now()}`, { method: "HEAD" }).then(
    ({ ok }) => ok,
    () => false,
  );
}

type One = { kind?: string; its: string; tag: string };

/** Sends these to npm, all at once, unless it has them. */
async function give(packages: One[]): Promise<void> {
  if (!process.env.GITHUB_ACTIONS) throw new Error("Only GitHub publishes: see RELEASES.md");
  // npm tells everybody where the files were that it was given, so it gets them from a folder that is nobody's.
  const work = mkdtempSync(join(tmpdir(), "veynode-publish-"));
  // A run that broke off goes on where it was, but only with the same files: each build is another one, as Apple's time
  // is in its signatures.
  const send = async ({ kind, its, tag }: One) => {
    const name = `${nameOf(kind)}@${its}`;
    const there = await shownAs(kind, its);
    if (there === (await integrityOf(archive(kind, its)))) return console.log(`${name}: npm had it`);
    if (there) throw new Error(anotherOne(name));
    const file = join(work, basename(archive(kind, its)));
    cpSync(archive(kind, its), file);
    const { exitCode, stderr } = await $`npm publish ${file} --access public --provenance --tag ${tag}`
      .nothrow()
      .quiet();
    if (exitCode !== 0) throw new Error(`npm did not take ${name}:\n${stderr.toString()}`);
    console.log(`${name}: npm has it`);
  };
  try {
    // Each to its end, also when another one fails: half of a file is no use to the next run.
    for (const given of await Promise.allSettled(packages.map(send)))
      if (given.status === "rejected") throw given.reason;
  } finally {
    rmSync(work, { recursive: true });
  }
}

const anotherOne = (name: string) =>
  `npm has another ${name}: start the release anew, with a higher version if it is out`;

/**
 * Only the package that names them says who gets them. npm calls the first version of a package `latest` whatever is asked,
 * and else nothing goes by the names of these.
 */
const programs = async () =>
  give(
    (
      await Promise.all(
        Object.keys(KINDS).map(async (kind): Promise<One[]> => [
          { kind, its: await runtimeVersion(kind), tag: "runtime" },
          ...(hasBoth ? [{ kind, its: version, tag: "latest" }] : []),
        ]),
      )
    ).flat(),
  );

async function publish(): Promise<void> {
  const tag = process.argv[3];
  if (tag !== "latest" && tag !== "next" && tag !== "beta") throw new Error("As what: latest, next or beta?");
  // npm takes minutes to show a package, and until then installs this one without its program and says nothing.
  for (const kind of Object.keys(KINDS)) {
    const its = await runtimeVersion(kind);
    const sum = await integrityOf(archive(kind, its));
    for (;;) {
      const there = await shownAs(kind, its);
      if (there && there !== sum) throw new Error(anotherOne(`${nameOf(kind)}@${its}`));
      if (there && (await isGiven(kind, its))) break;
      await Bun.sleep(3000);
    }
    console.log(`${nameOf(kind)}@${its}: npm gives it`);
  }
  await give([{ its: version, tag }]);
}

const steps: Record<string, () => Promise<void>> = { missing, runtime, whole, try: tryIt, programs, publish };
const step = steps[process.argv[2] ?? ""];
if (!step) throw new Error(`bun scripts/release.ts ${Object.keys(steps).join(" | ")}`);
await step();
if (step === runtime || step === whole)
  for (const file of readdirSync(OUT))
    if (file.endsWith(".tgz")) console.log(`${file}  ${(Bun.file(join(OUT, file)).size / 1e6).toFixed(1)} MB`);
