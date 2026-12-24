/** A path of Windows from a disk on: `C:\\a`, `C:/a`. Veynode writes it with `/`, and agents and their tools do as they like. */
const OF_DISK = /^[a-z]:[\\/]/i;

/** Whether a path says all of the way, and does not start in some folder. */
export const isWhole = (path: string): boolean => path.startsWith("/") || OF_DISK.test(path);

/** A path of Windows as Veynode writes it. Any other stays: elsewhere a name may have a `\\` in it. */
export const slashed = (path: string): string => (OF_DISK.test(path) ? path.replaceAll("\\", "/") : path);

/** The path in a `file:` URL: there one of Windows has a `/` before its disk. */
export const pathIn = (url: string): string =>
  decodeURIComponent(new URL(url).pathname).replace(/^\/(?=[a-z]:\/)/i, "");

/** A path as somebody in this folder writes it: one in there starts there. */
export function inFolder(path: string, folder: string): string {
  const whole = slashed(path);
  return whole.startsWith(`${folder}/`) ? whole.slice(folder.length + 1) : whole;
}

/** The same for all the paths in a text, which are in there in either way when the folder is one of Windows. */
export function withoutFolder(text: string, folder: string): string {
  const short = text.replaceAll(`${folder}/`, "");
  return OF_DISK.test(folder) ? short.replaceAll(`${folder.replaceAll("/", "\\")}\\`, "") : short;
}
