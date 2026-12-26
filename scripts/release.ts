/**
 * What `npm install -g @veynode/cli`, and install.sh and install.ps1 of apps/web/hosted, bring. .github/workflows/release.yml runs all of it
 * by hand; RELEASES.md says how. The version is the one in apps/node/package.json.
 *
 *     bun scripts/release.ts make [kind …]   packs it for these kinds of computer into dist, or for all. The Mac's needs
 *                                      a Mac with Apple silicon, the others that or Linux, with Zig
 *     bun scripts/release.ts whole     packs the package that names the others anew, once all of them are in dist
 *     bun scripts/release.ts try       installs that on this computer as people will, starts it and asks for its page
 *     bun scripts/release.ts programs  gives npm the programs, which nobody gets by themselves
 *     bun scripts/release.ts publish latest | next | beta   once npm gives those, sends the package that names them, under
 *                                      that name: then the version is out
 *
 * The last two on GitHub only, so that npm can say which commit and which run a version comes from.
 *
 * `VEYNODE_SIGN_IDENTITY` is the "Developer ID Application" certificate for the Mac's programs. They work without one
 * too, as neither npm nor install.sh has macOS ask who made them. Never use another kind: it has its owner's mail address
 * in it, for everybody to read.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { $ } from "bun";

import { version } from "../apps/node/package.json";
import { notices } from "./notices";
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
/** What the build makes that belongs to the program. */
const PARTS = [
  "veynode",
  "veynode.exe",
  "adapters",
  "apps",
  "computer",
  "browser",
  "displays",
  "mac-apps",
  "window-keys",
  "window-keys.exe",
  "holder",
  "screen-relay",
  "window",
];

/** What it is built from. Only of GitHub's: a commit of another copy is not there for others to look at. */
const COMMIT = process.env.GITHUB_SHA;

const isWindows = process.platform === "win32";

const nameOf = (kind?: string) => (kind === undefined ? NAME : `${NAME}-${kind}`);
const archive = (kind?: string) => join(OUT, `${nameOf(kind).slice(1).replace("/", "-")}-${version}.tgz`);
/** What npm knows its content by. */
const integrityOf = async (file: string) =>
  `sha512-${new Bun.CryptoHasher("sha512").update(await Bun.file(file).bytes()).digest("base64")}`;

async function make(): Promise<void> {
  const asked = process.argv.slice(3);
  const kinds = Object.entries(KINDS).filter(([kind]) => asked.length === 0 || asked.includes(kind));
  if (kinds.length < asked.length) throw new Error(`Which of ${Object.keys(KINDS).join(", ")}?`);
  rmSync(OUT, { recursive: true, force: true });
  const { text, parts } = await notices();
  const packing: Promise<void>[] = [];
  // The same for every kind of computer.
  await $`bun run --cwd ../web build`.cwd(NODE).quiet();
  for (const [kind, VEYNODE_TARGET] of kinds) {
    console.log(`${kind} …`);
    for (const part of PARTS) rmSync(join(NODE, "dist", part), { recursive: true, force: true });
    await $`bun run build:program`
      .cwd(NODE)
      .env({ ...process.env, VEYNODE_TARGET, ...(COMMIT && { VEYNODE_BUILD_COMMIT: COMMIT }) })
      .quiet();
    const folder = join(OUT, kind);
    mkdirSync(folder, { recursive: true });
    for (const part of PARTS)
      if (existsSync(join(NODE, "dist", part)))
        cpSync(join(NODE, "dist", part), join(folder, part), { recursive: true });
    const [os, cpu] = kind.split("-");
    // For the engine of the desktop, which has x264 in it.
    if (existsSync(join(folder, "screen-relay"))) cpSync(join(ROOT, "LICENSE-GPL"), join(folder, "LICENSE-GPL"));
    if (os === "darwin") {
      const signature = (await $`codesign -dvv ${join(folder, "veynode")}`.quiet()).stderr;
      if (signature.includes("Authority=") && !signature.includes("Authority=Developer ID Application"))
        throw new Error("It is signed with a certificate that has its owner's mail address in it");
    }
    await Bun.write(join(folder, "THIRD_PARTY_NOTICES.txt"), text);
    const sources = join(folder, "screen-relay/licenses/SOURCES");
    const engine = existsSync(sources) ? partsOfEngine(await Bun.file(sources).text()) : [];
    const about = { name: nameOf(kind), version, licence: LICENCE, commit: COMMIT };
    await Bun.write(join(folder, "sbom.cdx.json"), sbom(about, [...parts, ...engine]));
    const more = {
      description: `Veynode for ${kind}. Install ${NAME}, which brings it`,
      os: [os],
      cpu: [cpu],
      ...(os === "linux" && { libc: ["glibc"] }),
    };
    // It takes as long as the build and needs one processor, so the next one is built meanwhile.
    packing.push(pack(folder, kind, more));
  }
  await Promise.all(packing);
  // With only some of them it is for trying those.
  await packMain(kinds.map(([kind]) => kind));
}

/** The package that people install, which brings the one for their computer. */
async function packMain(kinds = Object.keys(KINDS)): Promise<void> {
  const sums: Record<string, string> = {};
  for (const kind of kinds)
    sums[kind] = new Bun.CryptoHasher("sha256").update(await Bun.file(archive(kind)).bytes()).digest("hex");
  const folder = join(OUT, "cli");
  await $`bun build scripts/vn.ts --target node --outfile ${join(folder, "vn.js")}`.cwd(ROOT).quiet();
  cpSync(join(ROOT, "README.md"), join(folder, "README.md"));
  await pack(folder, undefined, {
    description: "One interface for the coding agents, terminals and desktops on all your computers",
    // What npm's search goes by. The packages for each system have none: nobody is to install those.
    keywords: [
      ...["claude-code", "codex", "opencode", "coding-agent", "ai-agents", "agent-client-protocol", "mcp", "mcp-apps"],
      ...["remote-desktop", "remote-control", "terminal", "self-hosted", "cli"],
    ],
    type: "module",
    bin: { vn: "vn.js" },
    optionalDependencies: Object.fromEntries(kinds.map((kind) => [nameOf(kind), version])),
    // For install.sh and install.ps1.
    vn: { version, ...sums },
  });
}

async function pack(folder: string, kind: string | undefined, more: object): Promise<void> {
  for (const file of ["LICENSE", "NOTICE"]) cpSync(join(ROOT, file), join(folder, file));
  const about = {
    ...{ name: nameOf(kind), version, license: LICENCE },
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

/** npm's registry, with only this in it. */
async function registry({ pathname, origin }: URL): Promise<Response> {
  // As it calls them, without the scope.
  if (pathname.endsWith(".tgz")) return new Response(Bun.file(join(OUT, `veynode-${pathname.split("/").at(-1)}`)));
  const [, kind, rest] = /^\/@veynode(?:\/|%2f)cli(?:-(\w+-\w+))?(\/.*)?$/i.exec(pathname) ?? [];
  const file = archive(kind);
  if (!pathname.toLowerCase().startsWith("/@veynode") || !existsSync(file)) return new Response(null, { status: 404 });
  const about = await $`tar xzOf ${file} package/package.json`.json();
  const tarball = `${origin}/${nameOf(kind)}/-/${basename(file).slice("veynode-".length)}`;
  about.dist = { tarball, integrity: await integrityOf(file) };
  if (rest) return Response.json(about);
  return Response.json({ name: about.name, "dist-tags": { latest: version }, versions: { [version]: about } });
}

/** Nothing of this computer's own is touched, but the port has to be free. On Windows the folder stays in the PATH. */
async function tryIt(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "veynode-try-"));
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) => registry(new URL(request.url)) });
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
    // It was built on another system than it runs on, and is not started by the above.
    const engine = join(home, ".veynode/program", version, `screen-relay/relay-engine${isWindows ? ".exe" : ""}`);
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
      ])
        await $`codesign --verify --strict ${join(home, ".veynode/program", version, name)}`.quiet();
  } finally {
    await server.stop(true);
    rmSync(home, { recursive: true, force: true });
  }
  console.log(`${version} works on ${process.platform}-${process.arch}`);
}

/**
 * What npm says a package's content is. Empty while it does not show the package. Asked for the one version: the list of
 * all, which `npm view` reads, comes out of a cache that is up to five minutes old.
 */
async function shownAs(kind?: string): Promise<string> {
  try {
    const answer = await fetch(`https://registry.npmjs.org/${nameOf(kind).replace("/", "%2f")}/${version}`);
    return answer.ok ? (await answer.json()).dist.integrity : "";
  } catch {
    return "";
  }
}

/** Whether npm gives the file itself: it shows a package minutes before that. */
async function isGiven(kind: string): Promise<boolean> {
  const file = `${nameOf(kind)}/-/${basename(archive(kind)).slice("veynode-".length)}`;
  // Its cache may keep a "not found", so each question is another one.
  return fetch(`https://registry.npmjs.org/${file}?${Date.now()}`, { method: "HEAD" }).then(
    ({ ok }) => ok,
    () => false,
  );
}

/** Sends these to npm, all at once, unless it has them. */
async function give(kinds: (string | undefined)[], tag: string): Promise<void> {
  if (!process.env.GITHUB_ACTIONS) throw new Error("Only GitHub publishes: see RELEASES.md");
  // npm tells everybody where the files were that it was given, so it gets them from a folder that is nobody's.
  const work = mkdtempSync(join(tmpdir(), "veynode-publish-"));
  // A run that broke off goes on where it was, but only with the same files: each build is another one, as Apple's time
  // is in its signatures.
  const send = async (kind?: string) => {
    const there = await shownAs(kind);
    if (there === (await integrityOf(archive(kind)))) return console.log(`${nameOf(kind)}: npm had it`);
    if (there) throw new Error(`npm has another ${nameOf(kind)}@${version}: release a higher version`);
    const file = join(work, basename(archive(kind)));
    cpSync(archive(kind), file);
    const { exitCode, stderr } = await $`npm publish ${file} --access public --provenance --tag ${tag}`
      .nothrow()
      .quiet();
    if (exitCode !== 0) throw new Error(`npm did not take ${nameOf(kind)}:\n${stderr.toString()}`);
    console.log(`${nameOf(kind)}: npm has it`);
  };
  try {
    // Each to its end, also when another one fails: half of a file is no use to the next run.
    for (const given of await Promise.allSettled(kinds.map(send))) if (given.status === "rejected") throw given.reason;
  } finally {
    rmSync(work, { recursive: true });
  }
}

/** As `latest`, whoever the version is for: only the package that names them says who gets them. */
const programs = () => give(Object.keys(KINDS), "latest");

async function publish(): Promise<void> {
  const tag = process.argv[3];
  if (tag !== "latest" && tag !== "next" && tag !== "beta") throw new Error("As what: latest, next or beta?");
  // npm takes minutes to show a package, and until then installs this one without its program and says nothing.
  for (const kind of Object.keys(KINDS)) {
    const its = await integrityOf(archive(kind));
    for (;;) {
      const there = await shownAs(kind);
      if (there && there !== its)
        throw new Error(`npm has another ${nameOf(kind)}@${version}: release a higher version`);
      if (there && (await isGiven(kind))) break;
      await Bun.sleep(3000);
    }
    console.log(`${nameOf(kind)}: npm gives it`);
  }
  await give([undefined], tag);
}

const steps: Record<string, () => Promise<void>> = { make, whole: () => packMain(), try: tryIt, programs, publish };
const step = steps[process.argv[2] ?? ""];
if (!step) throw new Error(`bun scripts/release.ts ${Object.keys(steps).join(" | ")}`);
await step();
for (const file of existsSync(OUT) ? readdirSync(OUT) : [])
  if ((step === make || process.argv[2] === "whole") && file.endsWith(".tgz"))
    console.log(`${file}  ${(Bun.file(join(OUT, file)).size / 1e6).toFixed(1)} MB`);
