/**
 * Builds the two programs that macOS gives its permissions to: `bun scripts/build-holder.ts <folder>`.
 *
 * macOS gives Accessibility and Screen Recording to the program that started the one that needs them, and knows a program
 * without a certificate by its bytes. agent-desktop and the engine of screen-relay change with Veynode, and
 * would be asked about after each update. This one stays the same: the node puts it once at a place outside every
 * version (`apps/node/src/main/holder.ts`) and starts the two through it.
 *
 * One changed byte is another program to macOS. So an installed one is only replaced when its `revision` rises, and then
 * every person has to allow it again: raise it for nothing less than that. What is changed below without it only comes to
 * computers that have none yet, as the icon of the logo did: both kinds are out then, and have to do the same. The window that shows the way (`build-permission-guide.ts`) is a program of its own for that reason.
 *
 * The second one, in the folder `access`, is the same for the node, the agents and the terminals: files, the microphone,
 * the calendar and whatever else a command there may want. It is another program, so that who lets agents see the screen
 * has not given them every file with it, and the other way round.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { buildPermissionGuide } from "./build-permission-guide";

type Holder = {
  /** What System Settings calls it. */
  name: string;
  id: string;
  /** See above. */
  revision: number;
  /** In C: whether `name` is not the name of a program that it runs. */
  refuses: string;
  /** In C: `check` and `ask`, for the permissions one can ask about. */
  permissions: string;
  frameworks: string[];
  /** Why it wants what macOS asks the person about. Without a reason macOS ends the program that wants it. */
  reasons?: Record<string, string>;
  /** What a program with the hardened runtime may not even ask for otherwise. */
  entitlements?: string[];
};

const COMPUTER_USE: Holder = {
  name: "Veynode Computer Use",
  id: "com.veynode.computer-use",
  revision: 1,
  refuses: `strcmp(name, "relay-engine") != 0 && strcmp(name, "agent-desktop") != 0 &&
      strncmp(name, "agent-desktop-darwin-", 21) != 0`,
  permissions: String.raw`static int check(const char *permission) {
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
}`,
  frameworks: ["ApplicationServices"],
};

const ACCESS: Holder = {
  name: "Veynode",
  id: "com.veynode.access",
  revision: 1,
  refuses: `strcmp(name, "veynode") != 0`,
  // macOS has no call for Full Disk Access. This file is there for everybody, and only opens with it. To try puts the
  // program into the list, and asks the person nothing.
  permissions: String.raw`static int check(const char *permission) {
  if (strcmp(permission, "full_disk") != 0) return 2;
  int file = open("/Library/Application Support/com.apple.TCC/TCC.db", O_RDONLY | O_CLOEXEC);
  if (file < 0) return 1;
  close(file);
  return 0;
}

static int ask(const char *permission) { return check(permission); }`,
  frameworks: [],
  reasons: Object.fromEntries(
    Object.entries({
      DesktopFolder: "use files on your desktop",
      DocumentsFolder: "use files in your Documents folder",
      DownloadsFolder: "use files in your Downloads folder",
      RemovableVolumes: "use files on an external disk",
      NetworkVolumes: "use files on a network disk",
      FileProviderDomain: "use files in your cloud storage",
      AppData: "use the data of another app",
      AppleEvents: "control another app",
      AppleMusic: "use your music and media library",
      PhotoLibrary: "use your photos",
      Calendars: "use your calendar",
      CalendarsFullAccess: "use your calendar",
      Reminders: "use your reminders",
      RemindersFullAccess: "use your reminders",
      Contacts: "use your contacts",
      Microphone: "use the microphone",
      Camera: "use the camera",
      AudioCapture: "record the sound of this Mac",
      SpeechRecognition: "turn speech into text",
      BluetoothAlways: "use Bluetooth",
      LocalNetwork: "reach devices on your network",
      LocationWhenInUse: "know where this Mac is",
    }).map(([what, why]) => [`NS${what}UsageDescription`, `An agent or a terminal in Veynode wants to ${why}.`]),
  ),
  entitlements: [
    "automation.apple-events",
    "device.audio-input",
    "device.camera",
    "personal-information.addressbook",
    "personal-information.calendars",
    "personal-information.location",
    "personal-information.photos-library",
  ],
};

const sourceOf = ({ name, refuses, permissions, frameworks }: Holder) => String.raw`
/*
 * ${name} <program> [arguments...]
 * ${name} --ask <permission>
 * ${name} --check <permission>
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
${frameworks.map((one) => `#include <${one}/${one}.h>\n`).join("")}#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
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
  fprintf(stderr, "${name} does not run %s: %s\n", program, why);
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

${permissions}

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
  if (${refuses})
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

const plist = (inside: string) => `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
${inside}
</dict></plist>
`;

const infoOf = ({ name, id, revision, reasons = {} }: Holder) =>
  plist(`<key>CFBundleIdentifier</key><string>${id}</string>
<key>CFBundleName</key><string>${name}</string>
<key>CFBundleExecutable</key><string>${name}</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${revision}</string>
<key>CFBundleVersion</key><string>${revision}</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSUIElement</key><true/>${Object.entries(reasons)
    .map(([key, why]) => `\n<key>${key}</key><string>${why}</string>`)
    .join("")}`);

const CASE = "M280 0C284 254 273 265 0 265S-284 254 -280 0S-265 -265 0 -265S276 -254 280 0Z";
const SCREEN = "M222 -36C222 111 210 120 4 120S-214 111 -214 -36S-202 -192 4 -192S222 -183 222 -36Z";
const STALK = "M8 -242C10 -290 22 -314 52 -338";
/** What is cut out as a sticker, in one colour: its shadow, and its white edge. */
const edge = (color: string, more = "") => `<g stroke="${color}" stroke-width="92" ${more}>
<path d="${CASE}" fill="${color}"/><path d="${STALK}" stroke-width="122"/><circle cx="62" cy="-352" r="40" fill="${color}"/></g>`;

/** Veynode's logo (`Logo.tsx` of the web app), with the room around it that an icon has on a Mac. */
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
<defs>
<linearGradient id="ground" x2="0" y2="1"><stop stop-color="#5DB4FF"/><stop offset="1" stop-color="#1668F0"/></linearGradient>
<linearGradient id="case" x2="0" y2="1"><stop stop-color="#FFF6E2"/><stop offset=".45" stop-color="#FFEAC6"/><stop offset="1" stop-color="#FBDCAB"/></linearGradient>
<linearGradient id="screen" x2="0" y2="1"><stop stop-color="#26376B"/><stop offset="1" stop-color="#131C3D"/></linearGradient>
<clipPath id="tile"><rect width="1024" height="1024" rx="229"/></clipPath>
<clipPath id="in-case"><path d="${CASE}"/></clipPath>
<clipPath id="in-screen"><path d="${SCREEN}"/></clipPath>
</defs>
<g transform="translate(100 100) scale(.8047)"><g clip-path="url(#tile)">
<rect width="1024" height="1024" fill="url(#ground)"/>
<g transform="translate(520 700) rotate(-9) scale(1.3)" stroke-linecap="round" stroke-linejoin="round">
${edge("#0A1C44", 'opacity=".16" transform="translate(3 14)"')}
${edge("#FFF")}
<path d="${STALK}" stroke="#FBDCAB" stroke-width="30"/>
<circle cx="62" cy="-352" r="40" fill="#FF9D2E"/>
<ellipse cx="50" cy="-366" rx="13" ry="9" transform="rotate(-35 50 -366)" fill="#FFF" opacity=".75"/>
<path d="${CASE}" fill="url(#case)"/>
<path d="M-400 206Q0 222 400 206V400H-400Z" clip-path="url(#in-case)" fill="#EFC68C"/>
<path d="M-238 -150Q-232 -222 -160 -232" stroke="#FFF" stroke-opacity=".8" stroke-width="22"/>
<path d="${SCREEN}" fill="url(#screen)" stroke="#EFC68C" stroke-width="12"/>
<path d="M-120 -260H10L-150 260H-280Z" clip-path="url(#in-screen)" fill="#FFF" opacity=".07"/>
<g fill="#FFFAF0"><rect x="-112" y="-98" width="48" height="113" rx="24"/><rect x="72" y="-98" width="48" height="113" rx="24"/></g>
<path d="M-31 16Q4 62 39 16" stroke="#FFFAF0" stroke-width="17"/>
<g fill="#FF7F86"><ellipse cx="-152" cy="35" rx="40" ry="26"/><ellipse cx="160" cy="35" rx="40" ry="26"/></g>
<circle cx="-172" cy="166" r="19" fill="#FF9D2E"/>
<rect x="62" y="156" width="138" height="20" rx="10" fill="#1A2650"/>
</g></g></g></svg>`;

/** `identity`: the certificate to sign it with, or "-" for none. */
async function build(to: string, holder: Holder, identity: string): Promise<void> {
  const { name, revision, frameworks, entitlements } = holder;
  const app = join(to, `${name}.app`);
  const contents = join(app, "Contents");
  const making = join(to, "making");
  const icons = join(making, "icon.iconset");
  for (const folder of [join(contents, "MacOS"), join(contents, "Resources"), icons])
    mkdirSync(folder, { recursive: true });
  writeFileSync(join(contents, "Info.plist"), infoOf(holder));

  writeFileSync(join(making, "icon.svg"), ICON);
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const file = join(icons, `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`);
      await Bun.$`sips -s format png -z ${size * scale} ${size * scale} ${join(making, "icon.svg")} --out ${file}`.quiet();
    }
  await Bun.$`iconutil -c icns -o ${join(contents, "Resources", "icon.icns")} ${icons}`;

  const source = join(making, "holder.c");
  writeFileSync(source, sourceOf(holder));
  const linked = frameworks.flatMap((one) => ["-framework", one]);
  await Bun.$`xcrun clang -Os -Wall -Wextra -Werror -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 ${linked} -o ${join(contents, "MacOS", name)} ${source}`;
  const time = identity === "-" ? "--timestamp=none" : "--timestamp";
  const may: string[] = [];
  if (entitlements) {
    const file = join(making, "entitlements.plist");
    writeFileSync(file, plist(entitlements.map((one) => `<key>com.apple.security.${one}</key><true/>`).join("\n")));
    may.push("--entitlements", file);
  }
  await Bun.$`codesign --force --options runtime ${time} --sign ${identity} ${may} ${app}`.quiet();
  rmSync(making, { recursive: true });
  writeFileSync(join(to, "revision"), `${revision}\n`);
}

export async function buildHolders(to: string, identity = "-"): Promise<void> {
  rmSync(to, { recursive: true, force: true });
  await build(to, COMPUTER_USE, identity);
  await build(join(to, "access"), ACCESS, identity);
  await buildPermissionGuide(join(to, "permission-guide"), identity);
}

const [to] = process.argv.slice(2);
if (import.meta.main && to) await buildHolders(resolve(to));
