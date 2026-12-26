/**
 * Builds `outside.exe` of the MSIX package, by Zig: it starts the command it is given, and ends with it as with its code.
 * Windows lets what a program of a package starts out of the package, unless it is put into a job by a program in there,
 * as Bun does with all that it starts. This one is in that job instead. With `variable` the program to start is in that
 * variable, and only its arguments are given. See `outside` in apps/node/src/programs.ts.
 */
import { rmSync, writeFileSync } from "node:fs";

import { targetOf, zig } from "./build-store-starter";

const SOURCE = String.raw`
#include <windows.h>
#include <stdlib.h>
#include <wchar.h>

/* Ctrl+C is for the program, which may go on after it. */
static BOOL WINAPI stay(DWORD what) {
  (void)what;
  return TRUE;
}

int wmain(void) {
  /* As it was written: whoever put it into words did so for that program. */
  wchar_t *line = GetCommandLineW();
  if (*line == L'"') {
    line = wcschr(line + 1, L'"');
    if (!line) return 127;
    line++;
  } else
    while (*line && *line != L' ') line++;
  while (*line == L' ') line++;
#ifdef VARIABLE
  static wchar_t path[32768];
  DWORD got = GetEnvironmentVariableW(VARIABLE, path, 32768);
  if (!got || got >= 32768) return 127;
  SetEnvironmentVariableW(VARIABLE, NULL);
  size_t size = got + wcslen(line) + 4;
  wchar_t *whole = malloc(size * sizeof(wchar_t));
  if (!whole) return 127;
  swprintf(whole, size, L"\"%ls\" %ls", path, line);
  line = whole;
#endif
  SetConsoleCtrlHandler(stay, TRUE);
  STARTUPINFOW how;
  GetStartupInfoW(&how);
  PROCESS_INFORMATION it;
  if (!CreateProcessW(NULL, line, NULL, NULL, TRUE, CREATE_SUSPENDED, NULL, NULL, &how, &it)) return 127;
  /* So that it does not outlive this one. What it starts itself may, as with Bun. */
  HANDLE job = CreateJobObjectW(NULL, NULL);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {0};
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK;
  SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof limits);
  AssignProcessToJobObject(job, it.hProcess);
  ResumeThread(it.hThread);
  DWORD code = 1;
  WaitForSingleObject(it.hProcess, INFINITE);
  GetExitCodeProcess(it.hProcess, &code);
  return (int)code;
}
`;

export async function buildOutside(program: string, kind: "x64" | "arm64", variable?: string): Promise<void> {
  const file = `${program}.c`;
  writeFileSync(file, `${variable ? `#define VARIABLE L"${variable}"\n` : ""}${SOURCE}`);
  await Bun.$`${zig()} cc -target ${targetOf(kind)} -Os -s -municode -Wall -Werror -o ${program} ${file}`;
  rmSync(file);
  rmSync(program.replace(/\.exe$/, ".pdb"), { force: true });
}
