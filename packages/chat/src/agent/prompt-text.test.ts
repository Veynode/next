import { expect, test } from "bun:test"
import { writeLetter, writeSelection } from "@veynode/protocol"

import { askedAside, readPrompt, shortOf, wasStopped, wasSummarised } from "./prompt-text"

const element = (inside: string) => `<launch-selected-element>\n${inside}\n</launch-selected-element>`

test("a question on the side is what comes after the command", () => {
  expect(askedAside("/btw why bun?\nAnd not node?")).toBe("why bun?\nAnd not node?")
  expect(askedAside("/BTW\nwhy")).toBe("why")
  expect(askedAside("/btw ")).toBe("")
  for (const text of ["/btwhy", "/btw/file", "see /btw why", "btw why"]) expect(askedAside(text)).toBeUndefined()
})

test("an element that was pointed at on a page is not part of the words", () => {
  const start = element(
    '<react name="Start" rendered-at="/src/App.tsx:20:92" />\n<element tag="div">\n<source>/src/NewChat.tsx:38:5</source>\n</element>',
  )
  const plain = element('<element tag="p">\n</element>')
  expect(readPrompt(`${start}\n\n${plain}\n\n1. Make it wider\n2. And this`)).toEqual({
    text: "1. Make it wider\n2. And this",
    files: [
      { name: "Start", opens: { as: "html", detail: "NewChat.tsx:38", text: start } },
      { name: "<p>", opens: { as: "html", detail: "Selected element", text: plain } },
    ],
  })
  // One that is only talked about, and one that does not end.
  for (const text of ["What is <launch-selected-element></launch-selected-element>?", " <launch-selected-element>\nhm"])
    expect(readPrompt(text)).toEqual({ text, files: [] })
})

/** What is drawn of a prompt: its words, and of each thing beside them the name, what it is and what it opens to. */
const drawn = (all: string, hasPictures?: boolean) => {
  const { text, files } = readPrompt(all, hasPictures)
  return [text, ...files.map(({ name, opens }) => [name, opens?.detail, opens?.text])]
}

test("a command that was run is told with what it printed, not with its marks", () => {
  const ran = (all: string) => {
    const { text, files } = readPrompt(all)
    expect(text).toBe("")
    expect(files).toHaveLength(1)
    return files[0]?.ran
  }
  const marked = (input: string, stdout: string, stderr = "") =>
    `<bash-input>${input}</bash-input><bash-stdout>${stdout}</bash-stdout><bash-stderr>${stderr}</bash-stderr>`
  expect(ran(marked("docker rm -f demo", "demo\n…/shop git main "))).toEqual({
    command: "docker rm -f demo",
    output: "demo\n…/shop git main",
  })
  // What it printed is escaped, the command is not.
  expect(ran(marked(" a && b\nc", "&gt; 1 &amp;lt; 2", "no"))).toEqual({
    command: "a && b\nc",
    output: "> 1 &lt; 2\nno",
  })
  expect(ran("<bash-input>true</bash-input>")).toEqual({ command: "true", output: "" })
  expect(ran(marked("ls", "a\n".repeat(13)))?.short).toEqual({ command: "ls", output: `${"a\n".repeat(7)}a…` })
  expect(
    ran(
      "<user_shell_command>\n<command>\nls\n</command>\n<result>\nExit code: 0\nDuration: 0.1 seconds\nOutput:\na\nb\n</result>\n</user_shell_command>",
    ),
  ).toEqual({ command: "ls", output: "a\nb" })
})

test("a slash command is what was typed", () => {
  const command = "<command-name>/review</command-name>\n   <command-message>review</command-message>\n"
  expect(drawn(`${command}   <command-args>a.ts</command-args>`)).toEqual(["/review a.ts"])
  expect(drawn(`${command}   <command-args></command-args>`)).toEqual(["/review"])
})

test("texts that were pasted or taken from a terminal are beside the words", () => {
  // It ends where its own mark is, and what is in it stays as it is.
  const inside = "<bash-input>ls</bash-input>\n</pasted_content>\n@/a/b.ts"
  expect(drawn(`Look\n\n<pasted_content id="d4e0">\n${inside}\n</pasted_content id="d4e0">\n\nWhy?`)).toEqual([
    "Look\n\nWhy?",
    ["Pasted text", "3 lines", inside],
  ])
  expect(drawn(`Why?\n${writeSelection({ title: "Terminal 2", text: "  one" })}`)).toEqual([
    "Why?",
    ["Terminal 2", "1 line", "  one"],
  ])
  const lines = writeSelection({ path: "/work/src/a.ts", lines: [3, 4], text: "  one\n@/a/b.ts" })
  expect(drawn(`Why?\n${lines}`)).toEqual(["Why?", ["a.ts", "Lines 3–4", "  one\n@/a/b.ts"]])
  const quoted = writeSelection({ from: "chat", text: "It is in src/a.ts\n<bash-input>ls</bash-input>" })
  expect(drawn(`Why?\n${quoted}`)).toEqual([
    "Why?",
    ["It is in src/a.ts", "Quote · 2 lines", "It is in src/a.ts\n<bash-input>ls</bash-input>"],
  ])
  const inWindow = writeSelection({ app: "Notes", text: 'window "Milk"' })
  expect(drawn(`Why?\n${inWindow}`)).toEqual(["Why?", ["Notes", "Text in the window", 'window "Milk"']])
  expect(drawn("<!-- attach: Terminal | tab:0 -->\n> ❯ ls\n>\n> a\n\nWhy?")).toEqual([
    "Why?",
    ["Terminal", "3 lines", "❯ ls\n\na"],
  ])
  expect(drawn("<!-- reply 1 -->\n> It is a sum.\n> Or not.\n\nWhy?")).toEqual([
    "Why?",
    ["It is a sum.", "Quote · 2 lines", "It is a sum.\nOr not."],
  ])
})

test("what steers the model is not shown beside words", () => {
  const steering = '<artifact-view-context artifact="1">\n{}\n<by-others/>\n</artifact-view-context>\n\n'
  const notes = "<system-reminder>\nBe nice\n</system-reminder>"
  expect(drawn(`${steering}Wider\n\n${notes}`)).toEqual(["Wider"])
  expect(drawn("# AGENTS.md instructions for /a\n\n<INSTRUCTIONS>\nx\n</INSTRUCTIONS>\nHi")).toEqual(["Hi"])
  // Alone it is why the agent began.
  expect(drawn(notes)).toEqual(["", ["System reminder", "1 line", "Be nice"]])
})

test("what came in the person's name while they were away says what it is", () => {
  const event = (tag: string, inside: string) => drawn(`\n\n<${tag}>${inside}</${tag.split(" ")[0]}>`)[1]?.slice(0, 2)
  expect(event("ci-monitor-event", "The app is watching a/b-c PR #24 and")).toEqual(["a/b-c PR #24", "Pull request"])
  expect(event('scheduled-task name="nightly" file="/a"', "\nRun\n")).toEqual(["nightly", "Scheduled task"])
  expect(event('cross-session-message from="1" name="Web"', "\nDone\n")).toEqual(["Web", "From another session"])
  expect(event("task-notification", "<summary>Build ended</summary>")).toEqual(["Build ended", "Background task"])
  // One that nobody told us of.
  expect(event("deploy_event", "a\nb")).toEqual(["Deploy event", "2 lines"])
})

test("a comment on an Artifact is its words", () => {
  const comment =
    "[Artifact comment sent to Claude]\nArtifact: https://a\n\n=== BEGIN ARTIFACT COMMENT 9c ===\n> Why\n> this?\n=== END ARTIFACT COMMENT 9c ===\n\nReply there."
  expect(drawn(comment)).toEqual(["Why\nthis?", ["Artifact comment", "Artifact", comment]])
})

test("marks for pictures go where the pictures are drawn", () => {
  expect(drawn("[Image #1] [Image #2]\nToo wide\n[Image: source: /a/b c.png]", true)).toEqual(["Too wide"])
  for (const text of ["[Image #1] like [Image #2]", "As in [Image #1]"]) expect(drawn(text, true)).toEqual([text])
  expect(drawn("[Image #1] is gone")).toEqual(["[Image #1] is gone"])
})

test("tags that are only talked about stay", () => {
  for (const text of [
    "What is <bash-input>ls</bash-input>?",
    "<system-reminder>a</system-reminder> is what?",
    "```\n<system-reminder>\na\n</system-reminder>\n```",
    "<bash-input>ls",
    "<div>\n<p>a</p>\n</div>",
  ])
    expect(readPrompt(text)).toEqual({ text, files: [] })
})

test("files named at the beginning go with the words", () => {
  const [one, two] = ["/Users/a/Desktop/Recording at 3.20\u{202f}pm.mov", "~/b/two.png"]
  expect(readPrompt(`@"${one}" @${two}\nThis looks odd`)).toEqual({
    text: "This looks odd",
    files: [
      { name: "Recording at 3.20\u{202f}pm.mov", path: one },
      { name: "two.png", path: two },
    ],
  })
  // Dropped there.
  const shot = "/Users/a/Desktop/Simulator Screenshot - iPhone 18 - 2026-01-02 at 10.20.30.png"
  expect(readPrompt(`${shot} this`)).toEqual({ text: "this", files: [{ name: shot.slice(17), path: shot }] })
  expect(readPrompt("/a/My\\ b/c.ts why?").files).toEqual([{ name: "c.ts", path: "/a/My b/c.ts" }])
  for (const text of ["/opt/homebrew what of a.png", "/review src/a.ts", "/a/b.ts:12 why?"])
    expect(readPrompt(text)).toEqual({ text, files: [] })
  // In a sentence, a package, a folder, a person.
  for (const text of [`Look at @${two}`, "@types/node.js is old", '@"/Users/a/My folder" is empty', "@ann hi"])
    expect(readPrompt(text)).toEqual({ text, files: [] })
})

test("what another chat wrote is a file that opens to its words, whatever is in them", () => {
  const text = "See [Image #1] and <bash-input>ls</bash-input>"
  const letter = writeLetter({ kind: "done", chat: "a", from: "Codex · Look", text })
  expect(readPrompt(`Go on\n${letter}`)).toEqual({
    text: "Go on",
    files: [{ name: "Codex · Look", opens: { as: "text", sticker: "newChat", detail: "Is done", text } }],
  })
})

test("that the person stopped it is not something they said", () => {
  expect(wasStopped("[Request interrupted by user]")).toBe(true)
  expect(wasStopped("[Request interrupted by user for tool use]")).toBe(true)
  expect(wasStopped("<turn_aborted>\nThe user interrupted the turn.\n</turn_aborted>")).toBe(true)
  expect(wasStopped("Why does it say [Request interrupted by user]?")).toBe(false)
  expect(wasSummarised("This session is being continued from a previous conversation that ran out")).toBe(true)
})

test("a long text is short at first", () => {
  const lines = (count: number) => Array.from({ length: count }, (_, i) => `line ${i + 1}`).join("\n")
  expect(shortOf(lines(12))).toBeUndefined()
  expect(shortOf(lines(13))).toBe(`${lines(8)}…`)
  expect(shortOf("a".repeat(900))).toBeUndefined()
  expect(shortOf("a".repeat(901))).toBe(`${"a".repeat(600)}…`)
  expect(shortOf("字".repeat(451))).toBe(`${"字".repeat(300)}…`)
  // No sign is cut in two.
  expect(shortOf(`a${"😀".repeat(900)}`)).toBe(`a${"😀".repeat(599)}…`)
})
