/**
 * Builds the engine of screen-relay so that it needs nothing but the system: `bun scripts/build-screen-relay.ts
 * <folder> [win32-arm64 | win32-x64]`, on a Mac, or for Windows also on Linux. As its own installer builds it, it needs libraries of Homebrew's or
 * MSYS2's, by their version there. Here x264 and libwebsockets are built from their sources into it, and Opus for the
 * sound. OpenSSL is left out, as Veynode only listens on the loopback address, without TLS, and so is ffmpeg: on a Mac
 * the engine speaks to VideoToolbox itself, and on Windows x264 encodes. There only the part of ffmpeg is in it that
 * changes the rate of a sound.
 *
 * For Windows it is compiled by Zig, which brings what a program there is linked with: `brew install zig@0.15 nasm ninja`.
 *
 * It takes a minute, or a few for Windows, and is kept in `node_modules/.cache` for the next time.
 */
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";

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
/** Only for Windows. */
const MORE = {
  zlib: {
    version: "1.3.1",
    url: "https://github.com/madler/zlib/releases/download/v1.3.1/zlib-1.3.1.tar.gz",
    sha256: "9a93b2b7dfdac77ceba5a558a580e74667dd6fede4585b91eefb60f03b72df23",
  },
  ffmpeg: {
    version: "8.0.1",
    url: "https://ffmpeg.org/releases/ffmpeg-8.0.1.tar.xz",
    sha256: "05ee0b03119b45c0bdb4df654b96802e909e0a752f72e4fe3794f487229e5a41",
  },
};
/** It has no releases, only commits. */
const X264 = { url: "https://code.videolan.org/videolan/x264.git", commit: "b35605ace3ddf7c1a5d67a2eb553f034aef41d55" };
/** Raise it when what is done with them changes. */
const BUILD = 3;
const WINDOWS_BUILD = 1;
/** The oldest macOS it runs on. */
const MACOS = "13.0";

const ROOT = resolve(import.meta.dir, "..");

/** `kind`: of the computer it is for. This one, if it is a Mac, or one with Windows. */
export async function buildScreenRelay(to: string, kind = `darwin-${process.arch}`): Promise<void> {
  const isWindows = kind.startsWith("win32-");
  const from = isWindows ? [SOURCES, MORE, X264, kind, WINDOWS_BUILD] : [SOURCES, X264, MACOS, process.arch, BUILD];
  const key = new Bun.CryptoHasher("sha256").update(JSON.stringify(from)).digest("hex");
  const cache = join(ROOT, "node_modules", ".cache", "screen-relay", key.slice(0, 16));
  if (!existsSync(join(cache, "licenses"))) await (isWindows ? buildForWindows(cache, kind) : build(cache));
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
  const run = runner(work, env);
  const out = join(work, "out");
  const jobs = `-j${navigator.hardwareConcurrency}`;

  await Promise.all(Object.entries(SOURCES).map(([name, source]) => unpack(source, join(work, name))));
  await getX264(run);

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

  withoutTls(work);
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
  finish(work, into, "relay-engine");
}

type Run = (folder: string, ...command: string[]) => Promise<void>;

const runner =
  (work: string, env: Record<string, string | undefined>): Run =>
  async (folder, ...command) => {
    const child = Bun.spawn(command, { cwd: join(work, folder), env, stdout: "pipe", stderr: "pipe" });
    const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if ((await child.exited) !== 0) throw new Error(`${command.join(" ")} failed:\n${(out + err).slice(-4000)}`);
  };

async function getX264(run: Run): Promise<void> {
  await run(".", "git", "clone", "--quiet", X264.url, "x264");
  await run("x264", "git", "checkout", "--quiet", X264.commit);
}

/** What the engine takes of OpenSSL's is left out of its source. */
function withoutTls(work: string): void {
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
}

/** Puts the engine and what goes with it where it is kept. */
function finish(work: string, into: string, engine: string, more: (readonly [string, string])[] = []): void {
  const done = join(work, "done");
  mkdirSync(join(done, "licenses"), { recursive: true });
  for (const [from, name] of [
    ["screen-relay/relay-engine", engine],
    ["screen-relay/LICENSE", "licenses/screen-relay"],
    ["screen-relay/THIRD-PARTY-NOTICES.md", "licenses/screen-relay-notices.md"],
    ["libwebsockets/LICENSE", "licenses/libwebsockets"],
    ["opus/COPYING", "licenses/opus"],
    ["x264/COPYING", "licenses/x264"],
    ...more,
  ] as const)
    cpSync(join(work, from), join(done, name));
  writeFileSync(join(done, "licenses/SOURCES"), sourcesText(more.length > 0));
  cpSync(import.meta.path, join(done, "licenses/build-screen-relay.ts"));
  rmSync(into, { recursive: true, force: true });
  renameSync(done, into);
  rmSync(work, { recursive: true, force: true });
}

async function buildForWindows(into: string, kind: string): Promise<void> {
  const zig = Bun.which("zig@0.15") ?? Bun.which("zig");
  const isX64 = kind.endsWith("-x64");
  const missing = [!zig && "zig@0.15", isX64 && !Bun.which("nasm") && "nasm", !Bun.which("ninja") && "ninja"];
  if (!zig || missing.some(Boolean))
    throw new Error(`The engine for ${kind} needs: brew install ${missing.filter(Boolean).join(" ")}`);
  const work = `${into}.work`;
  rmSync(work, { recursive: true, force: true });
  const bin = join(work, "bin");
  mkdirSync(bin, { recursive: true });
  const cpu = isX64 ? "x86_64" : "aarch64";
  /** What the parts look for, by the names that GCC's have. */
  const tool = `${cpu}-w64-mingw32-`;
  const out = join(work, "out");
  const jobs = `-j${navigator.hardwareConcurrency}`;
  const program = (name: string, text: string) => {
    writeFileSync(join(bin, `${tool}${name}`), `#!/bin/sh\n${text}\n`);
    chmodSync(join(bin, `${tool}${name}`), 0o755);
  };
  // As old a processor as Bun's own `baseline` takes. Whose folder the sources were in is nobody's business.
  const flags = `-target ${cpu}-windows-gnu${isX64 ? " -mcpu=x86_64_v2" : ""} -ffile-prefix-map=${work}=.`;
  // ffmpeg asks for this, and Zig, which does it anyway, does not know the word.
  const known = 'for a; do shift; case $a in -Wl,--pic-executable*) ;; *) set -- "$@" "$a" ;; esac; done';
  for (const [names, it] of [
    [["cc", "gcc"], "cc"],
    [["c++", "g++"], "c++"],
  ] as const)
    for (const name of names) program(name, `${known}\nexec "${zig}" ${it} ${flags} "$@"`);
  for (const name of ["ar", "ranlib"]) program(name, `exec "${zig}" ${name} "$@"`);
  program("windres", `exec "${zig}" rc "$@"`);
  program("strip", "exit 0");
  program("nm", "exit 1");
  // That of a Mac does not read a file of Windows.
  program("strings", `for f; do :; done\nLC_ALL=C tr -cs '[:print:]' '\\n' < "$f"`);

  const run = runner(work, {
    ...process.env,
    PATH: [bin, process.env.PATH].join(delimiter),
    PKG_CONFIG_LIBDIR: join(out, "lib/pkgconfig"),
    PKG_CONFIG_PATH: "",
  });
  const cmake = async (name: string, ...options: string[]) => {
    const programs = Object.entries({ C_COMPILER: "cc", CXX_COMPILER: "c++", AR: "ar", RANLIB: "ranlib" });
    await run(
      name,
      ...["cmake", "-S", ".", "-B", "build", "-G", "Ninja", "-DCMAKE_BUILD_TYPE=Release"],
      ...["-DCMAKE_SYSTEM_NAME=Windows", `-DCMAKE_SYSTEM_PROCESSOR=${cpu}`, `-DCMAKE_INSTALL_PREFIX=${out}`],
      ...programs.map(([is, its]) => `-DCMAKE_${is}=${join(bin, tool + its)}`),
      `-DCMAKE_RC_COMPILER=${join(bin, `${tool}windres`)}`,
      ...options,
    );
    await run(name, "ninja", "-C", "build", "install");
  };

  await Promise.all(Object.entries({ ...SOURCES, ...MORE }).map(([name, source]) => unpack(source, join(work, name))));
  await getX264(run);
  mkdirSync(join(out, "lib/pkgconfig"), { recursive: true });
  mkdirSync(join(out, "include"), { recursive: true });
  await Promise.all([
    cmake(
      "opus",
      ...["-DBUILD_SHARED_LIBS=OFF", "-DOPUS_BUILD_TESTING=OFF", "-DOPUS_BUILD_PROGRAMS=OFF"],
      // It does not know how to ask an ARM processor under this compiler what it can do.
      ...(isX64 ? [] : ["-DOPUS_DISABLE_INTRINSICS=ON"]),
    ),
    cmake(
      "libwebsockets",
      ...["-DLWS_WITH_SSL=OFF", "-DLWS_WITH_SCHANNEL=OFF", "-DLWS_WITH_SHARED=OFF", "-DLWS_WITHOUT_TESTAPPS=ON"],
      ...["-DLWS_WITHOUT_CLIENT=ON", "-DLWS_WITHOUT_EXTENSIONS=ON", "-DLWS_WITH_ZLIB=OFF"],
      ...["-DLWS_WITH_SYS_ASYNC_DNS=OFF", "-DLWS_HAVE_PTHREAD_H=0", "-DDISABLE_WERROR=ON"],
      // In the part that starts programs, which the engine does not use.
      "-DCMAKE_C_FLAGS=-Wno-int-conversion",
    ),
    (async () => {
      const parts = "adler32 compress crc32 deflate infback inffast inflate inftrees trees uncompr zutil".split(" ");
      await Promise.all(parts.map((part) => run("zlib", `${tool}cc`, "-O2", "-c", `${part}.c`, "-o", `${part}.o`)));
      await run("zlib", `${tool}ar`, "rcs", join(out, "lib/libz.a"), ...parts.map((part) => `${part}.o`));
      for (const header of ["zlib.h", "zconf.h"]) cpSync(join(work, "zlib", header), join(out, "include", header));
    })(),
    (async () => {
      await run(
        "x264",
        ...["./configure", `--host=${cpu}-w64-mingw32`, `--cross-prefix=${tool}`, `--prefix=${out}`],
        ...["--enable-static", "--enable-pic", "--disable-cli", "--disable-opencl"],
      );
      await run("x264", "make", jobs, "install-lib-static");
    })(),
    (async () => {
      const without = ["everything", "programs", "doc", "avcodec", "avformat", "avfilter", "avdevice", "swscale"];
      const nor = ["network", "autodetect", "pthreads", "w32threads", "asm", "shared", "debug"];
      await run(
        "ffmpeg",
        ...["./configure", `--prefix=${out}`, "--enable-cross-compile", `--cross-prefix=${tool}`, "--enable-static"],
        ...[`--cc=${tool}cc`, `--cxx=${tool}c++`, "--target-os=mingw32", `--arch=${cpu}`],
        ...[...without, ...nor].map((name) => `--disable-${name}`),
      );
      await run("ffmpeg", "make", jobs, "install-libs", "install-headers");
    })(),
  ]);
  const about = (name: string, libs: string) =>
    writeFileSync(
      join(out, "lib/pkgconfig", `${name}.pc`),
      `Name: ${name}\nDescription: ${name}\nVersion: 1\nCflags: -I${out}/include\nLibs: -L${out}/lib ${libs}\n`,
    );
  about("zlib", "-lz");
  // Its own does not say what it needs of Windows.
  about("libwebsockets", "-lwebsockets_static -lws2_32 -liphlpapi -ldbghelp");

  withoutTls(work);
  await run(
    "screen-relay",
    // Not behind `make`: then it would take none of its own.
    ...["env", "CXXFLAGS=-O2 -s", "make", `CXX=${tool}c++`, "BACKENDS=windows", "HWENC=0", "PLATFORM_PKGS="],
    "relay-engine",
  );
  finish(work, into, "relay-engine.exe", [
    ["zlib/LICENSE", "licenses/zlib"],
    ["ffmpeg/COPYING.LGPLv2.1", "licenses/ffmpeg"],
  ]);
}

/** x264 is under the GPL, so whoever gets the engine has to be able to get its sources. */
function sourcesText(withMore: boolean): string {
  const { "screen-relay": relay, libwebsockets, opus } = SOURCES;
  return [
    "relay-engine is built from these. How, and what is changed in them, says build-screen-relay.ts beside this:",
    `screen-relay ${relay.version} (Apache-2.0): ${relay.url}`,
    `libwebsockets ${libwebsockets.version} (MIT): ${libwebsockets.url}`,
    `Opus ${opus.version} (BSD-3-Clause): ${opus.url}`,
    `x264 (GPL-2.0-or-later): ${X264.url} at ${X264.commit}`,
    ...(withMore
      ? [
          `zlib ${MORE.zlib.version} (Zlib): ${MORE.zlib.url}`,
          `libswresample and libavutil of FFmpeg ${MORE.ffmpeg.version} (LGPL-2.1-or-later): ${MORE.ffmpeg.url}`,
        ]
      : []),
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
  await Bun.$`tar x${url.endsWith(".xz") ? "J" : "z"} --strip-components 1 -C ${folder} < ${archive}`.quiet();
}

const [to, kind] = process.argv.slice(2);
if (import.meta.main && to) await buildScreenRelay(resolve(to), kind);
