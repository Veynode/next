import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Ubuntu keeps programs from being apart from the system, unless a profile lets them. A kernel without this has none. */
const RESTRICTS = "/proc/sys/kernel/apparmor_restrict_unprivileged_userns";
const RULES = "/etc/apparmor.d";
/** What a rule or a shell reads as something else. */
const PLAIN = /^[\w./+-]+$/;

/** A browser keeps its pages apart from the system, and Linux does not let it. */
export class NotAllowed extends Error {}

/** Whether the rule for Ubuntu does what is needed on this computer. */
const takesRule = (): boolean =>
  existsSync(RESTRICTS) && readFileSync(RESTRICTS, "utf8").trim() === "1" && existsSync(join(RULES, "abi/4.0"));

/**
 * What the person runs once, as root, so that Veynode's own browser starts. `program`: that browser, in the folder of its
 * version. The rule holds for all versions; without it the browser's own helper is given the right, each time anew.
 */
export function allowing(program: string, uid: number, hasRules = takesRule()): string {
  const folder = dirname(program);
  if (!hasRules || !PLAIN.test(program)) {
    const helper = `'${join(folder, "chrome-sandbox").replaceAll("'", `'\\''`)}'`;
    return `sudo chown root ${helper} && sudo chmod 4755 ${helper}`;
  }
  const name = `veynode-browser-${uid}`;
  const versions = join(dirname(folder), "*", program.slice(folder.length + 1));
  const lines = ["abi <abi/4.0>,", `profile ${name} ${versions} flags=(unconfined) {`, "  userns,", "}"];
  const file = join(RULES, name);
  const written = `printf '%s\\n' ${lines.map((line) => `'${line}'`).join(" ")} | sudo tee ${file}`;
  return `${written} && sudo apparmor_parser -r ${file}`;
}
