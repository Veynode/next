/**
 * Builds the small programs of the MSIX package, by Zig. Each starts the node's program with the words it was built for,
 * or with the one it is given, `start` or `desktop`. With `check` or `get` it speaks to the Microsoft Store for
 * `apps/node/src/main/store-updates.ts`, and says in lines what comes of it:
 *
 * - `check`: `version 1.2.3`, `none` or `failed <why>`.
 * - `get`: `share 0.4` while the next version comes, and `ready` when it is here. Then it waits for the line `install
 *   start` or `install desktop`, and has that version put in the place of this one. Windows ends all programs of the
 *   package for it, and then starts this one again, with that word. `failed <why>`: all goes on as it was.
 */
import { rmSync, writeFileSync } from "node:fs";

/** The interfaces are those of `winrt/windows.services.store.h` in the Windows SDK, called by the place of a method. */
const SOURCE = String.raw`
#define COBJMACROS
#include <windows.h>
#include <roapi.h>
#include <winstring.h>
#include <stdio.h>
#include <wchar.h>

/* Windows starts nothing again that has not run for a minute. */
#define RUN_MS 61000

typedef struct Object { void **methods; } Object;
#define CALL(object, place, types, ...) (((HRESULT(STDMETHODCALLTYPE *) types)((Object *)(object))->methods[place])((object), ##__VA_ARGS__))

static const GUID STATICS = {0x9c06ee5f, 0x15c0, 0x4e72, {0x93, 0x30, 0xd6, 0x19, 0x1c, 0xeb, 0xd1, 0x9c}};
static const GUID CONTEXT3 = {0xe26226ca, 0x1a01, 0x4730, {0x85, 0xa6, 0xec, 0xc8, 0x96, 0xe4, 0xae, 0x38}};
static const GUID ITERABLE = {0x6b076c51, 0x849e, 0x5ec5, {0xae, 0xd5, 0x9b, 0x05, 0x85, 0x59, 0x19, 0x02}};
static const GUID ASYNC_INFO = {0x00000036, 0, 0, {0xc0, 0, 0, 0, 0, 0, 0, 0x46}};
static const GUID WITH_WINDOW = {0x3e68d4bd, 0x7135, 0x4d10, {0x80, 0x18, 0x9f, 0xb6, 0xd9, 0xf3, 0x3f, 0xa1}};
static const GUID UNKNOWN = {0x00000000, 0, 0, {0xc0, 0, 0, 0, 0, 0, 0, 0x46}};
static const GUID AGILE = {0x94ea2b94, 0xe9cc, 0x49e0, {0xc0, 0xff, 0xee, 0x64, 0xca, 0x8f, 0x5b, 0x90}};
static const GUID PROGRESS = {0x961260f1, 0x7352, 0x5edf, {0x96, 0x66, 0x1f, 0x9a, 0x0a, 0x8e, 0xe4, 0x77}};

typedef struct { HSTRING family; UINT64 size, here; double share, whole; int state; } Status;
enum { COMPLETED = 3, LOW_BATTERY = 6, WIFI_RECOMMENDED = 7, WIFI_REQUIRED = 8 };

static void say(const char *format, ...) {
  va_list words;
  va_start(words, format);
  vprintf(format, words);
  va_end(words);
  putchar('\n');
  fflush(stdout);
}

static int start(const wchar_t *words) {
  static wchar_t at[32768], line[33000], home[32768];
  GetModuleFileNameW(NULL, at, 32768);
  *(wcsrchr(at, L'\\') + 1) = 0;
  swprintf(line, 33000, L"\"%lsveynode.exe\" %ls", at, words);
  DWORD got = GetEnvironmentVariableW(L"USERPROFILE", home, 32768);
  /* It gets a console that nobody sees, and nothing to read: else it takes that for a terminal, and asks there. */
  SECURITY_ATTRIBUTES passed = {sizeof passed, NULL, TRUE};
  HANDLE none = CreateFileW(L"NUL", GENERIC_READ | GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, &passed, OPEN_EXISTING, 0, NULL);
  STARTUPINFOW how = {sizeof how};
  how.dwFlags = STARTF_USESTDHANDLES;
  how.hStdInput = how.hStdOutput = how.hStdError = none;
  PROCESS_INFORMATION it;
  if (!CreateProcessW(NULL, line, NULL, NULL, TRUE, CREATE_NO_WINDOW, NULL, got ? home : NULL, &how, &it)) return 1;
  AllowSetForegroundWindow(it.dwProcessId);
  return 0;
}

/* The Store may send something to the window that it was given. */
static void pause(DWORD ms) {
  MSG message;
  MsgWaitForMultipleObjects(0, NULL, FALSE, ms, QS_ALLINPUT);
  while (PeekMessageW(&message, NULL, 0, 0, PM_REMOVE)) DispatchMessageW(&message);
}

/* Waits until it is over. The place of GetResults depends on whether it tells its progress. */
static HRESULT result(void *doing, int place, void **out) {
  void *info;
  HRESULT failed = CALL(doing, 0, (void *, const GUID *, void **), &ASYNC_INFO, &info);
  int status = 0;
  while (SUCCEEDED(failed) && SUCCEEDED(failed = CALL(info, 7, (void *, int *), &status)) && status == 0) pause(50);
  if (FAILED(failed)) return failed;
  if (status != 1) {
    HRESULT why = E_FAIL;
    CALL(info, 8, (void *, HRESULT *), &why);
    return FAILED(why) ? why : E_FAIL;
  }
  return CALL(doing, place, (void *, void **), out);
}

static HRESULT STDMETHODCALLTYPE asked(void *me, const GUID *what, void **out) {
  int is = IsEqualGUID(what, &UNKNOWN) || IsEqualGUID(what, &AGILE) || IsEqualGUID(what, &PROGRESS);
  *out = is ? me : NULL;
  return is ? S_OK : E_NOINTERFACE;
}
static ULONG STDMETHODCALLTYPE counted(void *me) { (void)me; return 1; }
static HRESULT STDMETHODCALLTYPE progressed(void *me, void *doing, Status now) {
  (void)me; (void)doing;
  say("share %.3f", now.whole);
  return S_OK;
}
static void *hearing[] = {asked, counted, counted, progressed};
static Object listener = {hearing};

static void *store, *silent, *updates;
static UINT32 count;

/* What the Store has for this package. */
static HRESULT look(void) {
  HSTRING name;
  const wchar_t *text = L"Windows.Services.Store.StoreContext";
  void *statics, *asking, *window;
  HRESULT failed;
  if (FAILED(failed = RoInitialize(RO_INIT_SINGLETHREADED))) return failed;
  if (FAILED(failed = WindowsCreateString(text, wcslen(text), &name))) return failed;
  if (FAILED(failed = RoGetActivationFactory(name, &STATICS, &statics))) return failed;
  if (FAILED(failed = CALL(statics, 6, (void *, void **), &store))) return failed;
  if (FAILED(failed = CALL(store, 0, (void *, const GUID *, void **), &CONTEXT3, &silent))) return failed;
  /* Nothing is shown in it, but the Store fails without one. */
  HWND own = CreateWindowExW(WS_EX_TOOLWINDOW, L"STATIC", L"Veynode", WS_POPUP, 0, 0, 0, 0, NULL, NULL, NULL, NULL);
  if (SUCCEEDED(CALL(store, 0, (void *, const GUID *, void **), &WITH_WINDOW, &window)))
    CALL(window, 3, (void *, HWND), own);
  if (FAILED(failed = CALL(store, 23, (void *, void **), &asking))) return failed;
  if (FAILED(failed = result(asking, 8, &updates))) return failed;
  return CALL(updates, 7, (void *, UINT32 *), &count);
}

static int check(void) {
  void *update, *package, *id;
  UINT64 version;
  HRESULT failed = look();
  if (SUCCEEDED(failed) && count == 0) return say("none"), 0;
  if (SUCCEEDED(failed)) failed = CALL(updates, 6, (void *, UINT32, void **), 0, &update);
  if (SUCCEEDED(failed)) failed = CALL(update, 6, (void *, void **), &package);
  if (SUCCEEDED(failed)) failed = CALL(package, 6, (void *, void **), &id);
  if (SUCCEEDED(failed)) failed = CALL(id, 7, (void *, UINT64 *), &version);
  if (FAILED(failed)) return say("failed 0x%08lx", failed), 1;
  /* Four numbers of 16 bits, the first one lowest. */
  say("version %u.%u.%u", (unsigned)(version & 0xffff), (unsigned)(version >> 16 & 0xffff), (unsigned)(version >> 32 & 0xffff));
  return 0;
}

/* place: 7 downloads, 8 also installs. */
static int act(int place) {
  void *all, *doing, *done;
  int state = 0;
  boolean may = 0;
  HRESULT failed = CALL(silent, 6, (void *, boolean *), &may);
  if (SUCCEEDED(failed) && !may) return say("failed automatic"), 0;
  if (SUCCEEDED(failed)) failed = CALL(updates, 0, (void *, const GUID *, void **), &ITERABLE, &all);
  if (SUCCEEDED(failed)) failed = CALL(silent, place, (void *, void *, void **), all, &doing);
  if (SUCCEEDED(failed) && place == 7) CALL(doing, 6, (void *, void *), &listener);
  if (SUCCEEDED(failed)) failed = result(doing, 10, &done);
  if (SUCCEEDED(failed)) failed = CALL(done, 6, (void *, int *), &state);
  if (FAILED(failed)) return say("failed 0x%08lx", failed), 0;
  if (state == LOW_BATTERY) return say("failed battery"), 0;
  if (state == WIFI_RECOMMENDED || state == WIFI_REQUIRED) return say("failed network"), 0;
  if (state != COMPLETED) return say("failed %d", state), 0;
  return 1;
}

static char line[64];
static DWORD WINAPI hear(void *none) {
  (void)none;
  if (!fgets(line, sizeof line, stdin)) line[0] = 0;
  return 0;
}

static int get(void) {
  ULONGLONG began = GetTickCount64();
  HRESULT failed = look();
  if (FAILED(failed)) return say("failed 0x%08lx", failed), 1;
  if (count == 0) return say("failed there is none"), 1;
  if (!act(7)) return 1;
  say("ready");
  HANDLE heard = CreateThread(NULL, 0, hear, NULL, 0, NULL);
  while (WaitForSingleObject(heard, 0) == WAIT_TIMEOUT) pause(200);
  /* Whoever started it has ended. */
  if (strncmp(line, "install ", 8)) return 0;
  while (GetTickCount64() - began < RUN_MS) pause(200);
  RegisterApplicationRestart(strstr(line, "desktop") ? L"desktop" : L"start", RESTART_NO_CRASH | RESTART_NO_HANG | RESTART_NO_REBOOT);
  int is = act(8);
  UnregisterApplicationRestart();
  if (is) say("failed it was installed, but this version still runs");
  return 1;
}

int WINAPI wWinMain(HINSTANCE me, HINSTANCE before, LPWSTR words, int how) {
  (void)me; (void)before; (void)how;
  /* What cmd.exe passes on ends with the space before a redirection. */
  for (size_t end = wcslen(words); end && words[end - 1] == L' ';) words[--end] = 0;
  if (!wcscmp(words, L"check")) return check();
  if (!wcscmp(words, L"get")) return get();
  return start(!wcscmp(words, L"start") || !wcscmp(words, L"desktop") ? words : WORDS);
}
`;

export function zig(): string {
  const found = Bun.which("zig@0.15") ?? Bun.which("zig");
  if (!found) throw new Error("This needs Zig: brew install zig@0.15");
  return found;
}

export const targetOf = (kind: "x64" | "arm64") => `${kind === "x64" ? "x86_64" : "aarch64"}-windows-gnu`;

export async function buildStarter(
  program: string,
  words: string,
  kind: "x64" | "arm64",
  source = SOURCE,
): Promise<void> {
  const file = `${program}.c`;
  writeFileSync(file, `#define WORDS L"${words}"\n${source}`);
  const how = ["-Os", "-s", "-municode", "-Wall", "-Werror", "-Wl,--subsystem,windows"];
  await Bun.$`${zig()} cc -target ${targetOf(kind)} ${how} -o ${program} ${file} -luser32 -lapi-ms-win-core-winrt-l1-1-0 -lapi-ms-win-core-winrt-string-l1-1-0`;
  rmSync(file);
  rmSync(program.replace(/\.exe$/, ".pdb"), { force: true });
}
