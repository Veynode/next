import { isSecret, withoutSecrets } from "@veynode/protocol";
import { plainBody } from "@veynode/protocol/printed";

const HIDDEN = "(hidden)";
/**
 * A word as `wordsOf` parts them, with its quotes, which are `\"` within others. A quote that nothing ends is a word by
 * itself.
 */
const WORD = /(?:\\"[^"]*\\"|[^\s"']|"(?:[^"\\]|\\.)*"|'[^']*')+|["']/g;
const QUOTED = /^(\\?["'])([^]*)\1$/;
/** Of any kind: that of a database has its password in it. */
const ADDRESS = /^[a-z][\w+.-]*:\/\//i;
/** `--token=…`, `Authorization: …`, `KEY=…`: the name with the dashes before it, what parts them, and the rest. */
const NAMED = /^(-{0,2}([\w.-]+)\s*[:=]\s*)([^]+)$/;

/** In a command `--key` is mostly one too. */
const signsIn = (name: string) => isSecret(name) || /(^|[_-])key$/i.test(name);

/** What may be told of an address, of something with a name, or of a text, whatever quotes are in it. */
function plainPart(part: string, plainRest = (rest: string): string => plainPart(rest)): string {
  if (ADDRESS.test(part)) return withoutSecrets(part);
  const [, before = "", name = "", rest = ""] = NAMED.exec(part) ?? [];
  if (!name) return plainBody(part);
  return before + (signsIn(name) ? HIDDEN : plainRest(rest));
}

function plainWord(word: string): string {
  const [, quote, inside = ""] = QUOTED.exec(word) ?? [];
  // It can be a header or JSON, which are one thing, and a whole command as well, as with `sh -c`.
  return quote ? quote + plainTarget(plainPart(inside)) + quote : plainPart(word, plainWord);
}

/** The command or the address of an MCP server, or what it said of them, without what signs somebody in, for an agent. */
export function plainTarget(target: string): string {
  let isNext = false;
  return target.replace(WORD, (word) => {
    const bare = QUOTED.exec(word)?.[2] ?? word;
    // A flag that wants nothing behind it may have such a name too.
    const isGiven = isNext && !bare.startsWith("--");
    const [, flag] = /^--?([\w-]+)$/.exec(bare) ?? [];
    isNext = !isGiven && flag !== undefined && signsIn(flag);
    return isGiven ? HIDDEN : plainWord(word);
  });
}

/** A shorter one may be a word that is in many a chat. */
const SECRET_FROM = 12;

/** What `plainTarget` leaves out of it, piece by piece, for whoever has to know it again. A path is none. */
export function secretsIn(target: string): string[] {
  const plain = plainTarget(target).toLowerCase();
  const pieces = target.match(/[^\s"'\\=:,;{}&?#@]+/g) ?? [];
  return pieces.filter((one) => one.length >= SECRET_FROM && !/^[~./]/.test(one) && !plain.includes(one.toLowerCase()));
}

/** Those among variables or headers. */
export const secretsAmong = (pairs: Record<string, string>): string[] =>
  Object.entries(pairs).flatMap(([name, value]) => secretsIn(JSON.stringify(`${name}: ${value}`)));

/** The same for what went wrong with it, where the target may stand in the middle of a sentence. */
export const plainError = (error: string, target: string): string =>
  plainTarget(error.replaceAll(target, plainTarget(target)));
