import { isSecret, withoutSecrets } from "@veynode/protocol";
import { plainBody } from "@veynode/protocol/printed";

const HIDDEN = "(hidden)";
/** A word as `wordsOf` parts them, with its quotes. A quote that nothing ends is a word by itself. */
const WORD = /(?:[^\s"']|"(?:[^"\\]|\\.)*"|'[^']*')+|["']/g;
/** Of any kind: that of a database has its password in it. */
const ADDRESS = /^[a-z][\w+.-]*:\/\//i;
/** `--token=…`, `Authorization: …`, `KEY=…`: the name with the dashes before it, what parts them, and the rest. */
const NAMED = /^(-{0,2}([\w.-]+)\s*[:=]\s*)([^]+)$/;

/** In a command `--key` is mostly one too. */
const signsIn = (name: string) => isSecret(name) || /(^|[_-])key$/i.test(name);

function plainWord(word: string): string {
  const [, quote, inside = ""] = /^(["'])([^]*)\1$/.exec(word) ?? [];
  if (quote) return quote + plainWord(inside) + quote;
  if (ADDRESS.test(word)) return withoutSecrets(word);
  const [, before = "", name = "", rest = ""] = NAMED.exec(word) ?? [];
  if (!name) return plainBody(word);
  return before + (signsIn(name) ? HIDDEN : plainWord(rest));
}

/** The command or the address of an MCP server, or what it said of them, without what signs somebody in, for an agent. */
export function plainTarget(target: string): string {
  let isNext = false;
  return target.replace(WORD, (word) => {
    // A flag that wants nothing behind it may have such a name too.
    const isGiven = isNext && !word.startsWith("--");
    const [, flag] = /^--?([\w-]+)$/.exec(word) ?? [];
    isNext = !isGiven && flag !== undefined && signsIn(flag);
    return isGiven ? HIDDEN : plainWord(word);
  });
}

/** The same for what went wrong with it, where the target may stand in the middle of a sentence. */
export const plainError = (error: string, target: string): string =>
  plainTarget(error.replaceAll(target, plainTarget(target)));
