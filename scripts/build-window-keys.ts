/**
 * Builds the program that hears both Ctrl keys, for Windows and for Linux with X11: `bun scripts/build-window-keys.ts
 * <program> <win32-x64 | win32-arm64 | linux-x64 | linux-arm64>`, by Zig. `bring-programs.ts` puts it beside the node,
 * whose `src/mcp/front-window.ts` starts it. Of the keyboard it keeps only whether something else was pressed meanwhile.
 * A Mac has `build-mac-apps.ts` for that. Under Wayland no program hears the keys of another one.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** What both have. `front` prints a line of JSON about the app in front. */
const COMMON = String.raw`
/*
 * window-keys: prints a line of JSON each time both Ctrl keys are down and nothing else is, about the app in front.
 * It ends with its input, so not later than whoever has started it. On Windows each line of that is the number of a
 * process, whose window it brings to the front.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { LEFT = 1, RIGHT = 2, BOTH = 3 };
static int down = 0;
/* Something else was pressed while one was held: that was a shortcut. */
static int spoiled = 0;

static int only_both(void);
static void tell_front(void);

/* which: LEFT, RIGHT, or 0 for any other key. A key that is held comes again and again. */
static void key(int which, int is_down) {
  if (!which) {
    if (is_down && down) spoiled = 1;
    return;
  }
  int before = down;
  down = is_down ? down | which : down & ~which;
  if (!down) spoiled = 0;
  if (down != BOTH || before == BOTH || spoiled) return;
  /* A release may have gone unheard, as while the screen was locked. */
  if (only_both()) tell_front();
  else down = which, spoiled = 0;
}

/* more: what else there is to say, as JSON with a comma after it. */
static void print(unsigned long pid, const char *app, const char *more) {
  printf("{\"pid\":%lu,%s\"app\":\"", pid, more);
  for (const unsigned char *at = (const unsigned char *)app; *at; at++) {
    if (*at == '"' || *at == '\\') printf("\\%c", *at);
    else if (*at >= 0x20) putchar(*at);
  }
  printf("\"}\n");
  fflush(stdout);
}
`;

const WINDOWS = String.raw`
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <dwmapi.h>
${COMMON}
static int held(int code) { return (GetAsyncKeyState(code) & 0x8000) != 0; }
static int only_both(void) {
  return held(VK_LCONTROL) && held(VK_RCONTROL) && !held(VK_SHIFT) && !held(VK_MENU) && !held(VK_LWIN) && !held(VK_RWIN);
}

/* What the program calls itself, as in the Task Manager, or else the name of its file. */
static void name_of(DWORD pid, char *name, int size) {
  WCHAR path[1024];
  DWORD length = 1024;
  name[0] = 0;
  HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
  if (!process) return;
  BOOL found = QueryFullProcessImageNameW(process, 0, path, &length);
  CloseHandle(process);
  if (!found) return;
  DWORD none, bytes = GetFileVersionInfoSizeW(path, &none);
  void *info = bytes ? malloc(bytes) : NULL;
  if (info && GetFileVersionInfoW(path, 0, bytes, info)) {
    struct { WORD language, page; } *known;
    UINT count;
    if (VerQueryValueW(info, L"\\VarFileInfo\\Translation", (void **)&known, &count) && count >= sizeof *known) {
      WCHAR asked[64], *said;
      wsprintfW(asked, L"\\StringFileInfo\\%04x%04x\\FileDescription", known->language, known->page);
      if (VerQueryValueW(info, asked, (void **)&said, &count) && count > 1)
        WideCharToMultiByte(CP_UTF8, 0, said, -1, name, size, NULL, NULL);
    }
  }
  free(info);
  if (name[0]) return;
  WCHAR *file = wcsrchr(path, L'\\'), *end = wcsrchr(path, L'.');
  if (end && end > file) *end = 0;
  WideCharToMultiByte(CP_UTF8, 0, file ? file + 1 : path, -1, name, size, NULL, NULL);
}

static void tell_front(void) {
  HWND window = GetForegroundWindow();
  DWORD pid = 0;
  char name[512];
  if (!window || !GetWindowThreadProcessId(window, &pid) || !pid) return;
  name_of(pid, name, sizeof name);
  /* What one sees of it: around that a window has a frame to pull at, which is clear. */
  RECT seen;
  char at[128] = "";
  if (SUCCEEDED(DwmGetWindowAttribute(window, DWMWA_EXTENDED_FRAME_BOUNDS, &seen, sizeof seen)))
    snprintf(at, sizeof at, "\"at\":{\"x\":%ld,\"y\":%ld,\"width\":%ld,\"height\":%ld},", seen.left, seen.top, seen.right - seen.left,
             seen.bottom - seen.top);
  print(pid, name, at);
}

static LRESULT CALLBACK hear(HWND window, UINT message, WPARAM w, LPARAM l) {
  if (message == WM_INPUT) {
    RAWINPUT input;
    UINT size = sizeof input;
    if (GetRawInputData((HRAWINPUT)l, RID_INPUT, &input, &size, sizeof(RAWINPUTHEADER)) != (UINT)-1 &&
        input.header.dwType == RIM_TYPEKEYBOARD) {
      RAWKEYBOARD *it = &input.data.keyboard;
      int code = it->VKey;
      /* Part of another key, and none itself. */
      if (code != 0xFF)
        key(code == VK_CONTROL ? (it->Flags & RI_KEY_E0 ? RIGHT : LEFT) : 0, !(it->Flags & RI_KEY_BREAK));
    }
  }
  return DefWindowProcW(window, message, w, l);
}

/* Its window with a frame, and not one that is drawn over all others. */
static BOOL CALLBACK bring_its(HWND window, LPARAM pid) {
  DWORD its = 0;
  GetWindowThreadProcessId(window, &its);
  LONG kind = GetWindowLongW(window, GWL_STYLE);
  if (its != (DWORD)pid || !(kind & WS_VISIBLE) || (kind & WS_CAPTION) != WS_CAPTION || GetWindow(window, GW_OWNER)) return TRUE;
  if (GetWindowLongW(window, GWL_EXSTYLE) & WS_EX_TOPMOST) return TRUE;
  /* Windows lets only the program do that which had the last input: so it gets one, of a mouse that does not move. */
  INPUT nothing = {.type = INPUT_MOUSE};
  SendInput(1, &nothing, sizeof nothing);
  if (IsIconic(window)) ShowWindow(window, SW_RESTORE);
  SetForegroundWindow(window);
  return FALSE;
}

static DWORD WINAPI hear_node(void *none) {
  char some[64];
  DWORD read;
  unsigned long pid = 0;
  while (ReadFile(GetStdHandle(STD_INPUT_HANDLE), some, sizeof some, &read, NULL) && read > 0)
    for (DWORD i = 0; i < read; i++) {
      if (some[i] >= '0' && some[i] <= '9') pid = pid * 10 + (some[i] - '0');
      else {
        if (pid) EnumWindows(bring_its, (LPARAM)pid);
        pid = 0;
      }
    }
  ExitProcess(0);
}

/* Not a program of a console: one would open for it. */
int WINAPI WinMain(HINSTANCE self, HINSTANCE before, LPSTR line, int show) {
  WNDCLASSW kind = {.lpfnWndProc = hear, .hInstance = self, .lpszClassName = L"VeynodeWindowKeys"};
  if (!RegisterClassW(&kind)) return 1;
  HWND window = CreateWindowExW(0, kind.lpszClassName, L"", 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, self, NULL);
  RAWINPUTDEVICE keyboards = {.usUsagePage = 1, .usUsage = 6, .dwFlags = RIDEV_INPUTSINK, .hwndTarget = window};
  if (!window || !RegisterRawInputDevices(&keyboards, 1, sizeof keyboards)) return 1;
  CreateThread(NULL, 0, hear_node, NULL, 0, NULL);
  MSG message;
  while (GetMessageW(&message, NULL, 0, 0) > 0) DispatchMessageW(&message);
  return 0;
}
`;

/** Declares what it uses of X11 itself: Zig brings no headers of it, and it is there wherever a desktop is. */
const LINUX = String.raw`
#include <dlfcn.h>
#include <poll.h>
#include <unistd.h>
${COMMON}
typedef struct _XDisplay Display;
typedef unsigned long XID;
typedef struct { int type; unsigned long serial; int send_event; Display *display; int extension, evtype; unsigned int cookie; void *data; } Cookie;
typedef union { int type; Cookie cookie; long pad[24]; } XEvent;
typedef struct { int deviceid, mask_len; unsigned char *mask; } XIEventMask;
/* The beginning of an XIRawEvent. */
typedef struct { int type; unsigned long serial; int send_event; Display *display; int extension, evtype; unsigned long time; int deviceid, sourceid, detail; } Raw;
enum { GENERIC = 35, RAW_PRESS = 13, RAW_RELEASE = 14, ALL_MASTERS = 1, ANY_TYPE = 0 };
enum { CTRL_L = 0xffe3, CTRL_R = 0xffe4, SHIFT_L = 0xffe1, SHIFT_R = 0xffe2, META_L = 0xffe7, SUPER_R = 0xffec, HYPER_R = 0xffee };

#define X11(of) \
  of(Display *, XOpenDisplay, (const char *)) \
  of(XID, XDefaultRootWindow, (Display *)) \
  of(int, XConnectionNumber, (Display *)) \
  of(int, XPending, (Display *)) \
  of(int, XNextEvent, (Display *, XEvent *)) \
  of(int, XGetEventData, (Display *, Cookie *)) \
  of(void, XFreeEventData, (Display *, Cookie *)) \
  of(int, XQueryExtension, (Display *, const char *, int *, int *, int *)) \
  of(int, XFlush, (Display *)) \
  of(int, XFree, (void *)) \
  of(int, XQueryKeymap, (Display *, char *)) \
  of(XID, XkbKeycodeToKeysym, (Display *, unsigned char, int, int)) \
  of(XID, XGetSelectionOwner, (Display *, XID)) \
  of(XID, XInternAtom, (Display *, const char *, int)) \
  of(int, XGetWindowProperty, (Display *, XID, XID, long, long, int, XID, XID *, int *, unsigned long *, unsigned long *, unsigned char **)) \
  of(void *, XSetErrorHandler, (int (*)(Display *, void *)))
#define XI(of) \
  of(int, XIQueryVersion, (Display *, int *, int *)) \
  of(int, XISelectEvents, (Display *, XID, XIEventMask *, int))
#define DECLARE(what, name, takes) static what (*name) takes;
X11(DECLARE)
XI(DECLARE)

static Display *display;
static XID root;

static int which(int code) {
  XID sign = XkbKeycodeToKeysym(display, code, 0, 0);
  return sign == CTRL_L ? LEFT : sign == CTRL_R ? RIGHT : 0;
}

static int only_both(void) {
  char map[32];
  int held = 0;
  XQueryKeymap(display, map);
  for (int code = 8; code < 256; code++) {
    if (!(map[code / 8] & 1 << code % 8)) continue;
    XID sign = XkbKeycodeToKeysym(display, code, 0, 0);
    if (sign == SHIFT_L || sign == SHIFT_R || (sign >= META_L && sign <= HYPER_R)) return 0;
    held |= which(code);
  }
  return held == BOTH;
}

static unsigned char *property(XID window, const char *name, int format, unsigned long *count) {
  XID type;
  int is;
  unsigned long rest;
  unsigned char *value = NULL;
  if (XGetWindowProperty(display, window, XInternAtom(display, name, 0), 0, 256, 0, ANY_TYPE, &type, &is, count, &rest, &value)) return NULL;
  if (value && is == format && *count > 0) return value;
  if (value) XFree(value);
  return NULL;
}

static unsigned long number(XID window, const char *name) {
  unsigned long count, *value = (unsigned long *)property(window, name, 32, &count);
  unsigned long it = value ? *value : 0;
  if (value) XFree(value);
  return it;
}

static void tell_front(void) {
  XID window = number(root, "_NET_ACTIVE_WINDOW");
  unsigned long count = 0, pid = window ? number(window, "_NET_WM_PID") : 0;
  if (!pid) return;
  /* Two names, each with its zero: the second is the app's. */
  unsigned char *names = property(window, "WM_CLASS", 8, &count);
  size_t first = names ? strlen((char *)names) + 1 : 0;
  print(pid, names ? (char *)names + (first < count ? first : 0) : "",
        /* Nothing can be drawn clear over the windows then. */
        XGetSelectionOwner(display, XInternAtom(display, "_NET_WM_CM_S0", 0)) ? "" : "\"isFlat\":true,");
  if (names) XFree(names);
}

/* A window may be gone before it is asked. Otherwise that would end the program. */
static int go_on(Display *of, void *error) { return 0; }

int main(void) {
  void *x11 = dlopen("libX11.so.6", RTLD_NOW), *xi = dlopen("libXi.so.6", RTLD_NOW);
  if (!x11 || !xi) return 1;
#define LOAD_FROM(from, name) if (!(*(void **)&name = dlsym(from, #name))) return 1;
#define LOAD_X11(what, name, takes) LOAD_FROM(x11, name)
#define LOAD_XI(what, name, takes) LOAD_FROM(xi, name)
  X11(LOAD_X11)
  XI(LOAD_XI)
  int extension, event, error, major = 2, minor = 2;
  if (!(display = XOpenDisplay(NULL)) || !XQueryExtension(display, "XInputExtension", &extension, &event, &error)) return 1;
  if (XIQueryVersion(display, &major, &minor)) return 1;
  XSetErrorHandler(go_on);
  root = XDefaultRootWindow(display);
  unsigned char bits[2] = {0, 1 << (RAW_PRESS - 8) | 1 << (RAW_RELEASE - 8)};
  XIEventMask mask = {ALL_MASTERS, sizeof bits, bits};
  XISelectEvents(display, root, &mask, 1);
  XFlush(display);
  struct pollfd both[2] = {{.fd = XConnectionNumber(display), .events = POLLIN}, {.fd = 0, .events = POLLIN}};
  for (;;) {
    while (XPending(display)) {
      XEvent next;
      XNextEvent(display, &next);
      if (next.type != GENERIC || next.cookie.extension != extension || !XGetEventData(display, &next.cookie)) continue;
      Raw *raw = next.cookie.data;
      if (raw->evtype == RAW_PRESS || raw->evtype == RAW_RELEASE) key(which(raw->detail), raw->evtype == RAW_PRESS);
      XFreeEventData(display, &next.cookie);
    }
    if (poll(both, 2, -1) < 0) continue;
    char none[64];
    if (both[1].revents && read(0, none, sizeof none) <= 0) return 0;
    if (both[0].revents & (POLLHUP | POLLERR)) return 1;
  }
}
`;

const CPUS: Record<string, string> = { x64: "x86_64", arm64: "aarch64" };

export async function buildWindowKeys(program: string, kind: string): Promise<void> {
  const [system, cpu = ""] = kind.split("-");
  const zig = Bun.which("zig@0.15") ?? Bun.which("zig");
  if (!zig) throw new Error("This needs Zig: brew install zig@0.15");
  const source = `${program}.c`;
  mkdirSync(dirname(program), { recursive: true });
  writeFileSync(source, system === "win32" ? WINDOWS : LINUX);
  // As old a glibc as Bun itself takes.
  const target = `${CPUS[cpu]}-${system === "win32" ? "windows-gnu" : "linux-gnu.2.17"}`;
  const libraries = system === "win32" ? ["-Wl,--subsystem,windows", "-luser32", "-lversion", "-ldwmapi"] : ["-ldl"];
  await Bun.$`${zig} cc -target ${target} -Os -s -Wall -Werror -o ${program} ${source} ${libraries}`;
  rmSync(source);
}

if (import.meta.main) await buildWindowKeys(process.argv[2]!, process.argv[3]!);
