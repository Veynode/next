import { dlopen, FFIType, ptr } from "bun:ffi";

import { isPackaged, ofWindows } from "../programs";

/** Of a console's input: it comes line by line, and what is typed is printed. */
const LINES = 0x2;
const ECHO = 0x4;
const READ_WRITE = 0xc0000000;
const SHARED = 0x3;
const OPEN_EXISTING = 3;
const INVALID = -1n;
/** More programs than this in one console count as this many. */
const MOST = 64;

/** `alone`: no program of the shell's runs in it. */
export type Reading = { echo: boolean; lines: boolean; alone: boolean };

const load = () =>
  dlopen(ofWindows("kernel32.dll"), {
    AttachConsole: { args: [FFIType.u32], returns: FFIType.bool },
    FreeConsole: { args: [], returns: FFIType.bool },
    SetConsoleCtrlHandler: { args: [FFIType.ptr, FFIType.bool], returns: FFIType.bool },
    CreateFileW: {
      args: [FFIType.ptr, FFIType.u32, FFIType.u32, FFIType.ptr, FFIType.u32, FFIType.u32, FFIType.ptr],
      returns: FFIType.i64,
    },
    GetConsoleMode: { args: [FFIType.i64, FFIType.ptr], returns: FFIType.bool },
    GetConsoleProcessList: { args: [FFIType.ptr, FFIType.u32], returns: FFIType.u32 },
    CloseHandle: { args: [FFIType.i64], returns: FFIType.bool },
  }).symbols;
let known: ReturnType<typeof load> | undefined;

/**
 * How the console of this shell reads what is typed. Windows tells only who is in it, so this goes in and out again: for
 * a process that has no console of its own, as the one that runs the terminals. Undefined: the shell is over.
 */
export function readingOf(shell: number): Reading | undefined {
  const windows = (known ??= load());
  // A Ctrl+C in there meanwhile is not for this one.
  windows.SetConsoleCtrlHandler(null, true);
  try {
    if (!windows.AttachConsole(shell)) return undefined;
    try {
      const name = Buffer.from("CONIN$\0", "utf16le");
      const input = windows.CreateFileW(ptr(name), READ_WRITE, SHARED, null, OPEN_EXISTING, 0, null);
      if (input === INVALID) return undefined;
      const mode = new Uint32Array(1);
      const isRead = windows.GetConsoleMode(input, ptr(mode));
      windows.CloseHandle(input);
      if (!isRead) return undefined;
      const inIt = windows.GetConsoleProcessList(ptr(new Uint32Array(MOST)), MOST);
      // The shell and this one, and in a package what let the shell out of it (`outside`).
      return { echo: (mode[0]! & ECHO) !== 0, lines: (mode[0]! & LINES) !== 0, alone: inIt <= (isPackaged ? 3 : 2) };
    } finally {
      windows.FreeConsole();
    }
  } finally {
    // The shells started from here take it over: they have to hear it.
    windows.SetConsoleCtrlHandler(null, false);
  }
}
