/**
 * Builds the program that macOS gives its permissions to: `bun scripts/build-holder.ts <folder>`.
 *
 * macOS gives Accessibility and Screen Recording to the program that started the one that needs them, and knows a program
 * without a certificate by its bytes. agent-desktop and the engine of screen-relay change with Veynode, and
 * would be asked about after each update. This one stays the same: the node puts it once at a place outside every
 * version (`apps/node/src/main/holder.ts`) and starts the two through it.
 *
 * One changed byte is another program to macOS. So an installed one is only replaced when `REVISION` rises, and then
 * every person has to allow it again: change the source, the icon or the `Info.plist` below for nothing less than that,
 * and raise it then. The window that shows the way (`build-permission-guide.ts`) is a program of its own for that reason.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { buildPermissionGuide } from "./build-permission-guide";

const REVISION = 1;
/** What System Settings calls it. */
const NAME = "Veynode Computer Use";

const SOURCE = String.raw`
/*
 * Veynode Computer Use <program> [arguments...]
 * Veynode Computer Use --ask accessibility | screen_recording
 * Veynode Computer Use --check accessibility | screen_recording
 *
 * Holds the permissions of this Mac for the programs it runs. It takes itself out of the chain of whatever started it,
 * so that macOS asks for it and not for a terminal, and stays as the parent of the program: one that took its place
 * would be asked for itself. It passes on the signals that end it, and ends as the program does.
 *
 * It runs only files with the names below, which belong to this user or the system and which nobody else can write.
 * That is against a mistake and not against an attacker: a program that already runs as this user can make such a file.
 *
 * With --ask it has macOS ask the person for a permission, which can also put it into the list in System Settings. With
 * --check it only looks. Both end with 0 when it has the permission.
 */
#include <ApplicationServices/ApplicationServices.h>
#include <dlfcn.h>
#include <errno.h>
#include <mach-o/dyld.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;

#define ITSELF "VEYNODE_HOLDER_ITSELF"
static const int ENDING[] = {SIGTERM, SIGINT, SIGHUP, SIGQUIT};
#define ENDINGS (sizeof ENDING / sizeof ENDING[0])

static volatile pid_t child = 0;

static void pass(int number) {
  if (child > 0) kill(child, number);
}

static int refuse(const char *program, const char *why) {
  fprintf(stderr, "Veynode Computer Use does not run %s: %s\n", program, why);
  return 126;
}

/* Becomes itself once more, now at the head of its own chain. The call for that is in no public header: a macOS
 * without it goes on, and asks for the program that started this one. */
static void stand_alone(char **argv) {
  if (getenv(ITSELF)) {
    unsetenv(ITSELF);
    return;
  }
  int (*disclaim)(posix_spawnattr_t *, int) = dlsym(RTLD_DEFAULT, "responsibility_spawnattrs_setdisclaim");
  char path[4096];
  uint32_t size = sizeof path;
  posix_spawnattr_t how;
  if (!disclaim || _NSGetExecutablePath(path, &size) != 0 || posix_spawnattr_init(&how) != 0) return;
  if (disclaim(&how, 1) == 0 && posix_spawnattr_setflags(&how, POSIX_SPAWN_SETEXEC) == 0) {
    setenv(ITSELF, "1", 1);
    pid_t none;
    posix_spawn(&none, path, NULL, &how, argv, environ);
    /* Only a failure comes back. */
    unsetenv(ITSELF);
  }
  posix_spawnattr_destroy(&how);
}

static int check(const char *permission) {
  if (strcmp(permission, "screen_recording") == 0) return CGPreflightScreenCaptureAccess() ? 0 : 1;
  return strcmp(permission, "accessibility") != 0 ? 2 : AXIsProcessTrusted() ? 0 : 1;
}

static int ask(const char *permission) {
  if (strcmp(permission, "screen_recording") == 0) return CGRequestScreenCaptureAccess() ? 0 : 1;
  if (strcmp(permission, "accessibility") != 0) return 2;
  const void *keys[] = {kAXTrustedCheckOptionPrompt};
  const void *values[] = {kCFBooleanTrue};
  CFDictionaryRef options = CFDictionaryCreate(NULL, keys, values, 1, &kCFTypeDictionaryKeyCallBacks,
                                               &kCFTypeDictionaryValueCallBacks);
  int allowed = AXIsProcessTrustedWithOptions(options);
  CFRelease(options);
  return allowed ? 0 : 1;
}

int main(int argc, char **argv) {
  if (argc == 3 && (strcmp(argv[1], "--ask") == 0 || strcmp(argv[1], "--check") == 0)) {
    stand_alone(argv);
    return strcmp(argv[1], "--ask") == 0 ? ask(argv[2]) : check(argv[2]);
  }
  if (argc < 2) {
    fprintf(stderr, "This keeps the permissions of macOS for Veynode, which starts it by itself.\n");
    return 2;
  }
  const char *program = argv[1];
  const char *slash = strrchr(program, '/');
  const char *name = slash ? slash + 1 : program;
  if (strcmp(name, "relay-engine") != 0 && strcmp(name, "agent-desktop") != 0 &&
      strncmp(name, "agent-desktop-darwin-", 21) != 0)
    return refuse(program, "it is none of Veynode's");
  struct stat file;
  if (stat(program, &file) != 0) return refuse(program, strerror(errno));
  if (!S_ISREG(file.st_mode)) return refuse(program, "it is not a file");
  if (file.st_uid != getuid() && file.st_uid != 0) return refuse(program, "it belongs to another user");
  if (file.st_mode & (S_IWGRP | S_IWOTH)) return refuse(program, "other users can write it");
  stand_alone(argv);

  /* A signal waits until there is a program to pass it to. That one starts as if it was started directly. */
  sigset_t ending, before;
  sigemptyset(&ending);
  for (size_t i = 0; i < ENDINGS; i++) sigaddset(&ending, ENDING[i]);
  sigprocmask(SIG_BLOCK, &ending, &before);
  struct sigaction action;
  memset(&action, 0, sizeof action);
  action.sa_handler = pass;
  action.sa_flags = SA_RESTART;
  sigemptyset(&action.sa_mask);
  for (size_t i = 0; i < ENDINGS; i++) sigaction(ENDING[i], &action, NULL);

  posix_spawnattr_t how;
  int failed = posix_spawnattr_init(&how);
  if (!failed) failed = posix_spawnattr_setsigmask(&how, &before);
  if (!failed) failed = posix_spawnattr_setsigdefault(&how, &ending);
  if (!failed) failed = posix_spawnattr_setflags(&how, POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_SETSIGDEF);
  pid_t started = 0;
  if (!failed) failed = posix_spawn(&started, program, NULL, &how, argv + 1, environ);
  if (failed) return refuse(program, strerror(failed));
  child = started;
  sigprocmask(SIG_SETMASK, &before, NULL);

  int status;
  while (waitpid(started, &status, 0) < 0)
    if (errno != EINTR) return 1;
  return WIFSIGNALED(status) ? 128 + WTERMSIG(status) : WEXITSTATUS(status);
}
`;

const INFO = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.veynode.computer-use</string>
<key>CFBundleName</key><string>${NAME}</string>
<key>CFBundleExecutable</key><string>${NAME}</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${REVISION}</string>
<key>CFBundleVersion</key><string>${REVISION}</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSUIElement</key><true/>
</dict></plist>
`;

/** A rounded square whose sides bend, as the face in Veynode's icon has it. */
function squircle(x: number, y: number, width: number, height: number): string {
  const bend = (value: number) => Math.sign(value) * Math.abs(value) ** (2 / 3.2);
  const points = Array.from({ length: 120 }, (_, i) => {
    const turn = (i / 120) * 2 * Math.PI;
    return `${(x + width * bend(Math.cos(turn))).toFixed(2)} ${(y + height * bend(Math.sin(turn))).toFixed(2)}`;
  });
  return `M${points.join("L")}Z`;
}

const ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
<linearGradient id="back" x1=".74" y1=".22" x2=".15" y2=".95"><stop stop-color="#EFF5FD"/><stop offset="1" stop-color="#D4E3F7"/></linearGradient>
<clipPath id="tile"><rect x="100" y="100" width="824" height="824" rx="185"/></clipPath>
</defs>
<rect x="100" y="100" width="824" height="824" rx="185" fill="url(#back)"/>
<g clip-path="url(#tile)"><g transform="translate(100 100) scale(.8047) translate(0 80) scale(16) rotate(-14 32 44) translate(-3 8.5) translate(32 39.5) scale(.8868) translate(-32 -34)">
<path d="M32 9.5C32 3.5 35 1.1 38.4 -2.3" fill="none" stroke="#1A6DF5" stroke-width="2.6" stroke-linecap="round"/>
<circle cx="40" cy="-4.9" r="4.2" fill="#B4D3FF"/>
<path d="${squircle(32, 34, 29.5, 26.5)}" fill="#328CFF"/>
<rect x="28" y="6.3" width="8" height="3.6" rx="1.8" fill="#1A6DF5"/>
<rect x="13.07" y="14.73" width="8" height="3.4" rx="1.7" transform="rotate(-38 17.07 16.43)" fill="#fff" opacity=".42"/>
<path d="${squircle(32, 33, 22, 15)}" fill="#122130"/>
<g fill="#FF8FB3" opacity=".5"><ellipse cx="18.5" cy="42.6" rx="3.4" ry="1.9"/><ellipse cx="45.5" cy="42.6" rx="3.4" ry="1.9"/></g>
<g fill="#E3EEFD"><rect x="24.3" y="27.2" width="4.8" height="13" rx="2.4"/><rect x="37.3" y="27.2" width="4.8" height="13" rx="2.4"/></g>
</g></g></svg>`;

/** `identity`: the certificate to sign it with, or "-" for none. */
export async function buildHolder(to: string, identity = "-"): Promise<void> {
  rmSync(to, { recursive: true, force: true });
  const contents = join(to, `${NAME}.app`, "Contents");
  const making = join(to, "making");
  const icons = join(making, "icon.iconset");
  for (const folder of [join(contents, "MacOS"), join(contents, "Resources"), icons])
    mkdirSync(folder, { recursive: true });
  writeFileSync(join(contents, "Info.plist"), INFO);

  writeFileSync(join(making, "icon.svg"), ICON);
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const file = join(icons, `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`);
      await Bun.$`sips -s format png -z ${size * scale} ${size * scale} ${join(making, "icon.svg")} --out ${file}`.quiet();
    }
  await Bun.$`iconutil -c icns -o ${join(contents, "Resources", "icon.icns")} ${icons}`;

  const source = join(making, "holder.c");
  writeFileSync(source, SOURCE);
  await Bun.$`xcrun clang -Os -Wall -Wextra -Werror -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 -framework ApplicationServices -o ${join(contents, "MacOS", NAME)} ${source}`;
  rmSync(making, { recursive: true });
  const time = identity === "-" ? "--timestamp=none" : "--timestamp";
  await Bun.$`codesign --force --options runtime ${time} --sign ${identity} ${join(to, `${NAME}.app`)}`.quiet();
  writeFileSync(join(to, "revision"), `${REVISION}\n`);
  await buildPermissionGuide(join(to, "permission-guide"), identity);
}

const [to] = process.argv.slice(2);
if (import.meta.main && to) await buildHolder(resolve(to));
