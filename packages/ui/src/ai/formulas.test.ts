import { expect, test } from "bun:test"

import { DISPLAYED, withFormulas } from "./formulas"

const D = DISPLAYED
const written = (text: string, streaming = false) => withFormulas(text, streaming).text
const same = (texts: string[], streaming = false) => {
  for (const text of texts) expect(withFormulas(text, streaming)).toEqual({ text, some: false })
}

test("every way to write a formula becomes the same one", () => {
  expect(written("a $x^2$ b \\(y_1\\) c")).toBe("a $$ x^2 $$ b $$ y_1 $$ c")
  expect(written("$$x$$ and \\[y\\]")).toBe(`$$ ${D}x $$ and $$ ${D}y $$`)
  expect(written("Sum:\n\n$$\n\\sum_i i % all\n\n+ 1\n$$\n\nend")).toBe(`Sum:\n\n$$ ${D}\\sum_i i   + 1 $$\n\nend`)
  expect(written("> \\[\n> a \\\\\n> = b\n> \\]")).toBe(`> $$ ${D}a \\\\ = b $$`)
  expect(written("- \\[\n  a\n  \\]")).toBe(`- $$ ${D}a $$`)
  expect(written("H$_2$O, the $n$th, $\\text{a $b$ c}$, $\\$5$")).toBe(
    "H$$ _2 $$O, the $$ n $$th, $$ \\text{a $b$ c} $$, $$ \\$5 $$",
  )
  expect(written("$a$$b$ and 速度$v$是")).toBe("$$ a $$\u200B$$ b $$ and 速度$$ v $$是")
  expect(written("| $P(A|B)$ | $P(A\\|B)$ |")).toBe("| $$ P(A\\vert B) $$ | $$ P(A\\vert B) $$ |")
})

test("prices and shell variables stay text", () => {
  const texts = [
    "It costs $5 and $10 total.",
    "US$20 or US$30",
    "花了$30，又花了$12",
    "$5-$10 each",
    "Pay $ 5 or $ 6",
    "from $5 to US$ 10",
    "US$20. Set `$HOME` or $HOME",
    "Set $HOME and $PATH, or $HOME/$USER, ${A}/${B}, $HOME:$PATH.",
    "Only $HOME",
    "环境变量$HOME和$PATH都要设置，$HOME、$PATH",
    "$FOO$BAR or ${FOO}${BAR}",
  ]
  same(texts)
  same(texts, true)
  // As it comes, the second price has no number yet.
  same(["US$20 or US$", "US$20 or US$ "], true)
  expect(written("$5 and $10, but $2x$\n")).toBe("$5 and $10, but $$ 2x $$\n")
})

test("code and addresses keep their dollars", () => {
  same([
    "`$x$` and ``a ` $y$``",
    "```sh\necho $$\n$a$\n```",
    "- one\n  ~~~\n  \\[a\\]\n  ~~~",
    "[a](https://example.com/?$a=1&$)",
    "```\nstill open $x$",
    "\\$x\\$ and \\\\(x\\\\)",
  ])
  expect(written("`$a$` $b$ `$c$`")).toBe("`$a$` $$ b $$ `$c$`")
})

test("what is not closed is text, and comes only when it is a formula", () => {
  same(["so \\(x^2", "so \\[x^2\n\nnext", "so $x^2\nand$", "pid $$ and"])
  // Beside a formula, two dollars would begin one.
  expect(written("pid $$ and\n\n\\(y\\)")).toBe("pid \\$\\$ and\n\n$$ y $$")
  for (const open of ["\\(x^2", "$$\n\\sum_i", "\\[\nx\n\n", "$$x$", "$\\frac{a", "$x^2 +"])
    expect(withFormulas(`so\n${open}`, true)).toEqual({ text: "so\n", some: true })
  for (const closed of ["$x$", "$2x^2$", "$2x^2$ "]) expect(withFormulas(closed, true).some).toBe(true)
  // Words go on after it: it was none.
  expect(withFormulas("pid $$ and\n\nmore", true).text).toBe("pid $$ and\n\nmore")
})
