import {
  codeToTokensWithThemes,
  createShikiPrimitiveAsync,
  getLastGrammarState,
  type GrammarState,
  type LanguageRegistration,
} from "shiki/core"
import { createJavaScriptRegexEngine, defaultJavaScriptRegexConstructor } from "shiki/engine/javascript"
import dark from "shiki/themes/github-dark-default.mjs"
import light from "shiki/themes/github-light.mjs"

export type Highlighter = Awaited<ReturnType<typeof start>>

/**
 * Safari takes 5 ms for each regex with flag `v` and a class like `[$_\p{L}\p{M}\p{N}]`, and a language has hundreds.
 * ES2018 has flag `u` instead: the first TypeScript is there in 0.3 s and not in 1.8. Only `\p{print}`, in YAML, cannot
 * be said with it.
 */
const engine = createJavaScriptRegexEngine({
  regexConstructor: (pattern) =>
    defaultJavaScriptRegexConstructor(pattern, { target: pattern.includes("\\p{print}") ? "auto" : "ES2018" }),
})

/**
 * A line that takes longer gets one colour from there on, and the lines after it wrong ones. After shiki's own 500 ms
 * that is the first line of C++ on a slow phone; without a limit a minified file keeps it busy for minutes.
 */
const LINE_MS = 2000

/** Of shiki only what makes tokens: `createHighlighterCore` brings what writes HTML with it. */
export async function start() {
  const shiki = await createShikiPrimitiveAsync({ themes: [light, dark], langs: [], engine })
  return {
    load: (...languages: LanguageRegistration[]) => shiki.loadLanguage(...languages),
    /** `after`: how the grammar stood where this text begins, which is `state` of what is before it. */
    tokens: (text: string, lang: string, after?: GrammarState) => {
      const lines = codeToTokensWithThemes(shiki, text, {
        lang,
        themes: { light: "github-light", dark: "github-dark-default" },
        tokenizeTimeLimit: LINE_MS,
        ...(after && { grammarState: after }),
      })
      return { lines, state: getLastGrammarState(shiki, lines) }
    },
  }
}
