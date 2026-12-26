import type { ChosenIcon } from "./requests";

/** What a computer is called and looks like from the moment it is in the account. */
export type ComputerLook = { name?: string | undefined; icon?: ChosenIcon | undefined };

/** Where the name begins. It is the last thing there, as it may have spaces. */
const NAME = " --name ";
const word = (text: string) => encodeURIComponent(text).replace(/['()*!~]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);

/**
 * What follows a login code, in the same quotes. Letters and digits of every script stay as they are, and all else is
 * written with %, as each shell takes other signs for its own. A `vn` from before finds the code and leaves this alone.
 */
export function writeLook({ name, icon }: ComputerLook): string {
  const called = name?.trim().replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, word);
  return (icon ? ` --icon ${[icon.kind, icon.color].filter(Boolean).join(":")}` : "") + (called ? NAME + called : "");
}

/** Finds it in what a person pasted. What cannot be read is left out: the computer is added all the same. */
export function readLook(text: string): ComputerLook {
  const at = text.indexOf(NAME);
  const [, kind, color] = / --icon ([\w-]{1,32})(?::([\w-]{1,32}))?/.exec(at < 0 ? text : text.slice(0, at)) ?? [];
  const [written = ""] = at < 0 ? [] : text.slice(at + NAME.length).split(/['"]/);
  return { name: plain(written)?.trim().slice(0, 100) || undefined, icon: kind ? { kind, color } : undefined };
}

function plain(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}
