/**
 * Builds the engine of screen-relay for this Mac so that it needs nothing but macOS: `bun scripts/build-screen-relay.ts
 * <folder>`. As its own installer builds it, it needs libraries of Homebrew's, by their version there. Here x264 and
 * libwebsockets are built from their sources into it, and Opus for the sound. ffmpeg and OpenSSL are left out: on a Mac
 * the engine speaks to VideoToolbox itself, and Veynode only listens on the loopback address, without TLS.
 *
 * It takes a minute, and is kept in `node_modules/.cache` for the next time.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** A change to any of these, to `BUILD` or to `MACOS` builds it anew. */
const SOURCES = {
  "screen-relay": {
    version: "0.2.0",
    url: "https://registry.npmjs.org/screen-relay/-/screen-relay-0.2.0.tgz",
    sha256: "787c0d65a21982b2cdd94926c4cd8ba168807973d960ce70ca2b99d7d69144c3",
  },
  libwebsockets: {
    version: "5.1.0",
    url: "https://github.com/warmcat/libwebsockets/archive/refs/tags/v5.1.0.tar.gz",
    sha256: "9acbba00aaa9e6178ae09c6f920d95449b527c1417e81d2cdd4103bc6d64d13f",
  },
  opus: {
    version: "1.6",
    url: "https://downloads.xiph.org/releases/opus/opus-1.6.tar.gz",
    sha256: "b7637334527201fdfd6dd6a02e67aceffb0e5e60155bbd89175647a80301c92c",
  },
};
/** It has no releases, only commits. */
const X264 = { url: "https://code.videolan.org/videolan/x264.git", commit: "b35605ace3ddf7c1a5d67a2eb553f034aef41d55" };
/** Raise it when what is done with them changes. */
const BUILD = 3;
/** The oldest macOS it runs on. */
const MACOS = "13.0";

const ROOT = resolve(import.meta.dir, "..");

export async function buildScreenRelay(to: string): Promise<void> {
  const key = new Bun.CryptoHasher("sha256")
    .update(JSON.stringify([SOURCES, X264, MACOS, process.arch, BUILD]))
    .digest("hex");
  const cache = join(ROOT, "node_modules", ".cache", "screen-relay", key.slice(0, 16));
  if (!existsSync(join(cache, "relay-engine"))) await build(cache);
  rmSync(to, { recursive: true, force: true });
  cpSync(cache, to, { recursive: true });
}

async function build(into: string): Promise<void> {
  const work = `${into}.work`;
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const env = {
    ...process.env,
    MACOSX_DEPLOYMENT_TARGET: MACOS,
    SDKROOT: (await Bun.$`xcrun --sdk macosx --show-sdk-path`.text()).trim(),
    // Only what is built here, never what Homebrew has.
    PKG_CONFIG_LIBDIR: join(work, "out/lib/pkgconfig"),
    // libwebsockets asks macOS for its DNS servers, which the engine's Makefile does not know.
    LDLIBS: "-framework SystemConfiguration",
  };
  const run = async (folder: string, ...command: string[]) => {
    const child = Bun.spawn(command, { cwd: join(work, folder), env, stdout: "pipe", stderr: "pipe" });
    const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if ((await child.exited) !== 0) throw new Error(`${command.join(" ")} failed:\n${(out + err).slice(-4000)}`);
  };
  const out = join(work, "out");
  const jobs = `-j${navigator.hardwareConcurrency}`;

  await Promise.all(Object.entries(SOURCES).map(([name, source]) => unpack(source, join(work, name))));
  await run(".", "git", "clone", "--quiet", X264.url, "x264");
  await run("x264", "git", "checkout", "--quiet", X264.commit);

  await run(
    "x264",
    ...["./configure", `--prefix=${out}`, "--enable-static", "--enable-pic", "--disable-cli", "--disable-opencl"],
    `--extra-cflags=-mmacosx-version-min=${MACOS}`,
  );
  await run("x264", "make", jobs, "install-lib-static");
  await run(
    "libwebsockets",
    ...["cmake", "-S", ".", "-B", "build", "-DCMAKE_BUILD_TYPE=Release", `-DCMAKE_INSTALL_PREFIX=${out}`],
    ...["-DLWS_WITH_SSL=OFF", "-DLWS_WITH_SHARED=OFF", "-DLWS_WITHOUT_TESTAPPS=ON", "-DLWS_WITHOUT_CLIENT=ON"],
  );
  await run("libwebsockets", "cmake", "--build", "build", jobs);
  await run("libwebsockets", "cmake", "--install", "build");
  await run(
    "opus",
    ...["cmake", "-S", ".", "-B", "build", "-DCMAKE_BUILD_TYPE=Release", `-DCMAKE_INSTALL_PREFIX=${out}`],
    ...["-DBUILD_SHARED_LIBS=OFF", "-DOPUS_BUILD_TESTING=OFF", "-DOPUS_BUILD_PROGRAMS=OFF"],
    // It puts the paths of its sources into what it says of an error: whose folder they were in is nobody's business.
    `-DCMAKE_C_FLAGS=-ffile-prefix-map=${work}=.`,
  );
  await run("opus", "cmake", "--build", "build", jobs);
  await run("opus", "cmake", "--install", "build");
  // The system's own, which brings no such file.
  writeFileSync(join(out, "lib/pkgconfig/zlib.pc"), "Name: zlib\nDescription: zlib\nVersion: 1\nLibs: -lz\n");

  const main = join(work, "screen-relay/src/engine/server/main.cpp");
  let code = readFileSync(main, "utf8");
  for (const [is, instead] of [
    ['  info.alpn = "http/1.1";\n', ""],
    [
      "info.ssl_cert_filepath = config.cert.c_str(); info.ssl_private_key_filepath = config.key.c_str();",
      'std::cerr << "This build has no TLS\\n"; return 1;',
    ],
  ] as const) {
    if (!code.includes(is)) throw new Error(`screen-relay is another than this was written for: no ${is.trim()}`);
    code = code.replace(is, () => instead);
  }
  writeFileSync(main, code);
  await run(
    "screen-relay",
    ...["make", "CXX=clang++", "HWENC=0", "PLATFORM_PKGS=", "relay-engine"],
    `BACKEND_FLAGS_macos=-mmacosx-version-min=${MACOS} -Werror=unguarded-availability-new`,
  );
  await run("screen-relay", "strip", "relay-engine");
  const needs = await Bun.$`otool -L ${join(work, "screen-relay/relay-engine")}`.text();
  const foreign = needs
    .split("\n")
    .slice(1)
    .filter((line) => line.trim() && !/^\s+\/(System|usr\/lib)\//.test(line));
  if (foreign.length > 0) throw new Error(`The engine needs more than macOS:\n${foreign.join("\n")}`);

  const done = join(work, "done");
  mkdirSync(join(done, "licenses"), { recursive: true });
  for (const [from, name] of [
    ["screen-relay/relay-engine", "relay-engine"],
    ["screen-relay/LICENSE", "licenses/screen-relay"],
    ["screen-relay/THIRD-PARTY-NOTICES.md", "licenses/screen-relay-notices.md"],
    ["libwebsockets/LICENSE", "licenses/libwebsockets"],
    ["opus/COPYING", "licenses/opus"],
    ["x264/COPYING", "licenses/x264"],
  ] as const)
    cpSync(join(work, from), join(done, name));
  writeFileSync(join(done, "licenses/SOURCES"), sourcesText());
  cpSync(import.meta.path, join(done, "licenses/build-screen-relay.ts"));
  rmSync(into, { recursive: true, force: true });
  renameSync(done, into);
  rmSync(work, { recursive: true, force: true });
}

/** x264 is under the GPL, so whoever gets the engine has to be able to get its sources. */
function sourcesText(): string {
  const { "screen-relay": relay, libwebsockets, opus } = SOURCES;
  return [
    "relay-engine is built from these. How, and what is changed in them, says build-screen-relay.ts beside this:",
    `screen-relay ${relay.version} (Apache-2.0): ${relay.url}`,
    `libwebsockets ${libwebsockets.version} (MIT): ${libwebsockets.url}`,
    `Opus ${opus.version} (BSD-3-Clause): ${opus.url}`,
    `x264 (GPL-2.0-or-later): ${X264.url} at ${X264.commit}`,
    "As a whole it is under the GNU General Public License, version 3: LICENSE-GPL.",
    "",
  ].join("\n");
}

async function unpack({ url, sha256 }: { url: string; sha256: string }, folder: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const archive = new Uint8Array(await response.arrayBuffer());
  const got = new Bun.CryptoHasher("sha256").update(archive).digest("hex");
  if (got !== sha256) throw new Error(`${url} is not what it was: ${got}`);
  mkdirSync(folder);
  await Bun.$`tar xz --strip-components 1 -C ${folder} < ${archive}`.quiet();
}

const [to] = process.argv.slice(2);
if (import.meta.main && to) await buildScreenRelay(resolve(to));
