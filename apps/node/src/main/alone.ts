import { dlopen, ptr } from "bun:ffi";

const SETSIGDEF = 0x04;
const SETSIGMASK = 0x08;
const SETEXEC = 0x40;

const textOf = (text: string) => Buffer.from(`${text}\0`);

/**
 * Becomes this program, on a Mac, which answers for itself from then on. macOS asks the person for the microphone and
 * the camera in the name of what started a program, and ends the program when that does not say what it wants them for,
 * as the node does not. Its number and its pipes stay as they are.
 */
export function becomeAlone(command: string[]): never {
  const { symbols } = dlopen("/usr/lib/libSystem.B.dylib", {
    posix_spawn: { args: ["ptr", "ptr", "ptr", "ptr", "ptr", "ptr"], returns: "i32" },
    posix_spawnattr_init: { args: ["ptr"], returns: "i32" },
    posix_spawnattr_setflags: { args: ["ptr", "i16"], returns: "i32" },
    posix_spawnattr_setsigdefault: { args: ["ptr", "ptr"], returns: "i32" },
    posix_spawnattr_setsigmask: { args: ["ptr", "ptr"], returns: "i32" },
  });
  const how = ptr(new BigUint64Array(1));
  symbols.posix_spawnattr_init(how);
  symbols.posix_spawnattr_setflags(how, SETEXEC | SETSIGDEF | SETSIGMASK);
  // It hears every signal as if it was started directly.
  symbols.posix_spawnattr_setsigdefault(how, ptr(new Uint32Array([0xffffffff])));
  symbols.posix_spawnattr_setsigmask(how, ptr(new Uint32Array(1)));
  try {
    // In no public header. A macOS without it goes on, and asks in the name of the one before.
    dlopen("/usr/lib/libSystem.B.dylib", {
      responsibility_spawnattrs_setdisclaim: { args: ["ptr", "i32"], returns: "i32" },
    }).symbols.responsibility_spawnattrs_setdisclaim(how, 1);
  } catch {}
  const words = command.map(textOf);
  const env = Object.entries(process.env).map(([name, value]) => textOf(`${name}=${value}`));
  const listOf = (texts: Buffer[]) => ptr(new BigUint64Array([...texts.map((text) => BigInt(ptr(text))), 0n]));
  const failed = symbols.posix_spawn(ptr(new Int32Array(1)), ptr(words[0]!), null, how, listOf(words), listOf(env));
  // Only a failure comes back.
  console.error(`${command[0]} could not be started (${failed})`);
  process.exit(126);
}
