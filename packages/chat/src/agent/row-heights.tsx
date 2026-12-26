import { responseBlocks, responseBlocksWithPaths } from "@veynode/ui/markdown"
import { heightOf, heightSample, type Readings, type Sample } from "@veynode/virtual-list"
import { markdownSample } from "@veynode/virtual-list/markdown"
import { blockOf, linesOf, px, textIn, type TextReading, WORDS } from "@veynode/virtual-list/text"

import { AppCard } from "../apps/AppCard"
import { InlineAppFrame } from "../apps/InlineApp"
import type { ChatTakeover } from "../model"
import { readTakeover } from "../parts/takeover-height"
import { TakeoverCard } from "../parts/TakeoverCard"
import { AgentRow, NONE } from "./AgentRow"
import { mentionsIn } from "./mentions"
import { labelOf } from "./option-label"
import { madeHeight, sentHeight, sizeAt } from "./picture-size"
import { answeredOf } from "./QuestionCard"
import { isAsking } from "./ToolStep"
import type { Field } from "./question-fields"
import { askedIn, askedOf } from "./question-form"
import {
  loosePictures,
  type Picture,
  type PlanItem,
  type PromptItem,
  type QuestionItem,
  type Ran,
  type TextItem,
  type TimelineItem,
  type ToolItem,
  waits,
} from "./timeline"
import type { Row } from "./rows"
import { givenOf } from "./SecretCard"
import { cameToNothing, textOf } from "./steps"
import { TurnEnd } from "./TurnEnd"
import { videoHeight } from "./video-room"
import { rowsOfWorkflow } from "./workflow"

/**
 * How high an agent's rows are, before they are drawn. The rows below are drawn once out of sight, and what is said
 * here is only how others differ from them. Undefined for a row that is drawn to know: a question about a change or
 * a text that is open above it, a secret that is asked for, and what still grows.
 */

/** Without the item's own id and place in the log, which do not show. */
type Shown<T> = T extends TimelineItem ? Omit<T, "id" | "seq"> : never

const row = (item: Shown<TimelineItem>, time?: string) => (
  <AgentRow
    item={{ id: "sample", seq: 0, ...item } as TimelineItem}
    nested={NONE}
    time={time}
    live={false}
    running={false}
    cwd=""
    onAnswer={() => {}}
  />
)
const tool = (content: ToolItem["content"], more?: Partial<ToolItem>) =>
  row({
    kind: "tool",
    title: "Sample",
    toolKind: "read",
    status: "completed",
    startedAt: 0,
    content,
    locations: [],
    ...more,
  })
const words = (text: string): ToolItem["content"] => [{ type: "content", content: { type: "text", text } }]

const find = (el: Element, slot: string) => el.querySelector(`[data-slot="${slot}"]`)!
/** Undefined as soon as one of them is. */
const sum = (heights: (number | undefined)[]) =>
  heights.reduce<number | undefined>((all, one) => (all === undefined || one === undefined ? undefined : all + one), 0)

/** Any will do: only what is under the picture is read. */
const VIDEO = { width: 160, height: 90, seconds: 1 }
const RAN = { command: WORDS, output: WORDS }
const prompt: Sample<(item: PromptItem, time: boolean, density?: number) => number | undefined> = {
  node: row(
    {
      kind: "prompt",
      at: 0,
      text: WORDS,
      short: WORDS,
      images: [],
      files: [
        { name: "sample.txt" },
        { name: "sample.mp4", at: "/sample.mp4", video: VIDEO },
        { name: "sample", ran: { ...RAN, short: RAN } },
      ],
    },
    "00:00",
  ),
  read: (el) => {
    const content = find(el, "message-content")
    const [ran, bubble] = [...el.querySelectorAll('[data-slot="bubble"]')] as [Element, Element]
    const text = textIn(bubble)
    const more = heightOf(find(bubble, "show-more"))
    const around = heightOf(bubble) - text.drawn - more
    const file = heightOf(find(el, "attached-file"))
    const videoName = heightOf(find(el, "video-name"))
    const gap = px(getComputedStyle(content).rowGap)
    const separator = heightOf(el) - heightOf(content)
    const width = px(getComputedStyle(content).width)
    // Pictures without a text leave it free (styles.css).
    const endRoom = px(getComputedStyle(content).getPropertyValue("--end-room")) || 0
    const [command, output] = [...find(ran, "terminal-screen").children].map(textIn) as [TextReading, TextReading]
    const frame = heightOf(ran) - command.drawn - output.drawn - more
    const ranHeight = ({ short, ...whole }: Ran) => {
      const said = short ?? whole
      // With colours or a line that was written over, the text is not what is drawn.
      if (said.output.includes("\u001b") || said.output.includes("\r")) return undefined
      return sum([
        frame,
        said.command ? command.height(`$ ${said.command}`) : 0,
        said.output ? output.height(said.output) : 0,
        short ? more : 0,
      ])
    }
    return (item, time, density) => {
      // Their signs are wider than an @.
      if (mentionsIn(item.text, item.mentions ?? []).length > 0) return undefined
      const loose = loosePictures(item).map(([, image]) => image)
      const parts = [
        ...(loose.length > 0
          ? [sentHeight(sizesOf(loose, density), item.text || item.files.length > 0 ? width : width - endRoom)]
          : []),
        ...item.files.map((one, i) => {
          if (one.ran) return ranHeight(one.ran)
          if (!one.video || one.at === undefined) return file
          const isLast = !item.text && i === item.files.length - 1
          return videoHeight(one.video, isLast ? width - endRoom : width) + videoName
        }),
        ...(item.text
          ? [sum([around, text.height(item.short ?? item.text), item.short === undefined ? 0 : more])]
          : []),
      ]
      return sum([time ? separator : 0, gap * Math.max(0, parts.length - 1), ...parts])
    }
  },
}

const failed: Sample<(title: string) => number | undefined> = {
  node: row({ kind: "notice", tone: "error", title: WORDS, words: WORDS }),
  read: (el) => textIn(find(el, "failed-title").firstElementChild!).height,
}

const info: Sample<(title: string, detail?: string) => number | undefined> = {
  node: row({ kind: "notice", tone: "info", title: WORDS, detail: WORDS }),
  read: (el) => {
    const content = find(el, "marker-content")
    const detail = textIn(content.firstElementChild!)
    const title = textIn(content)
    const around = heightOf(el) - title.drawn
    return (first, second) => sum([around, title.height(first), second ? detail.height(second) : 0])
  },
}

const plan: Sample<(entries: PlanItem["entries"]) => number | undefined> = {
  node: row({ kind: "plan", entries: [{ content: WORDS, status: "pending", priority: "medium" }] }),
  read: (el) => {
    const list = el.querySelector("ol")!
    const text = textIn(list)
    const gap = px(getComputedStyle(list).rowGap)
    const around = heightOf(el) - text.drawn
    return (entries) =>
      sum([around, gap * Math.max(0, entries.length - 1), ...entries.map(({ content }) => text.height(content))])
  },
}

const files: Sample<(count: number) => number> = {
  node: tool(["a", "b"].map((path) => ({ type: "diff", path, oldText: "a", newText: "b" }))),
  read: (el) => {
    const step = find(el, "tool-step")
    const one = heightOf(step.firstElementChild!)
    const gap = heightOf(step) - 2 * one
    return (count) => count * one + (count - 1) * gap
  },
}

/** A question's card under a step, with the space between them. */
const permission: Sample<(names: string[], command?: string, note?: string) => number | undefined> = {
  node: tool(words(WORDS), {
    toolKind: "execute",
    status: "running",
    // Blank: a word would load what colours code.
    command: "\u00a0",
    ask: { requestId: "sample", options: [{ optionId: "sample", name: WORDS, kind: "allow_once" }] },
  }),
  read: (el) => {
    const card = find(el, "confirmation")
    const [title, said, code, actions] = [...card.children] as [Element, Element, Element, Element]
    const gap = px(getComputedStyle(card).rowGap)
    const above = px(getComputedStyle(card.parentElement!).rowGap)
    const around = heightOf(card) - [title, said, code, actions].reduce((all, part) => all + heightOf(part), 3 * gap)
    const note = textIn(said)
    const noteFrame = heightOf(said) - note.drawn
    const button = actions.firstElementChild!
    const name = textIn(button)
    const nameFrame = heightOf(button) - name.drawn
    const least = px(getComputedStyle(button).minHeight)
    const between = px(getComputedStyle(actions).rowGap)
    const pre = code.querySelector("pre")!
    const block = blockOf(pre)
    const { font, letterSpacing, lineHeight } = block
    const most = px(getComputedStyle(pre).maxHeight)
    const codeFrame = heightOf(pre) - lineHeight
    const titleHeight = heightOf(title)
    const codeHeight = (text: string) => {
      const lines = linesOf([{ text, font, letterSpacing }], block)
      return lines === undefined ? undefined : Math.min(most, codeFrame + lines * lineHeight)
    }
    const nameHeight = (text: string) => {
      const height = name.height(text)
      return height === undefined ? undefined : Math.max(least, nameFrame + height)
    }
    return (names, command, said) => {
      const parts = [
        titleHeight,
        ...(said ? [sum([noteFrame, note.height(said)])] : []),
        ...(command ? [codeHeight(command)] : []),
        sum([between * Math.max(0, names.length - 1), ...names.map(nameHeight)]),
      ]
      return sum([above, around, gap * (parts.length - 1), ...parts])
    }
  },
}

const CHOICES = [{ value: "sample", label: WORDS, description: WORDS }]
const field = { name: "sample", label: WORDS, required: false }
const ASKED: Field[] = [
  { ...field, type: "choice", choices: CHOICES },
  { ...field, type: "choices", choices: CHOICES },
  { ...field, type: "boolean" },
  { ...field, type: "text" },
]

const question: Sample<(item: QuestionItem) => number | undefined> = {
  node: row({ kind: "question", message: WORDS, fields: ASKED.map((one, i) => ({ ...one, name: `sample ${i}` })) }),
  read: (el) => {
    const card = find(el, "question")
    const parts = [...card.children]
    const gap = px(getComputedStyle(card).rowGap)
    const around = heightOf(card) - parts.reduce((all, part) => all + heightOf(part), gap * (parts.length - 1))
    const line = (part: Element) => {
      const text = textIn(part)
      const frame = heightOf(part) - text.drawn
      return (said: string) => sum([frame, text.height(said)])
    }
    const chosen = (set: Element) => {
      const one = find(set, "question-choice")
      const asked = textIn(find(set, "field-legend"))
      const [label, description] = [...one.lastElementChild!.children] as [Element, Element]
      const [name, more] = [textIn(label), textIn(description)]
      const between = px(getComputedStyle(one.parentElement!).rowGap)
      const frame = heightOf(one) - name.drawn - more.drawn
      const rest = heightOf(set) - asked.drawn - heightOf(one)
      return (said: string, choices: typeof CHOICES | { label: string; description?: string | undefined }[]) =>
        sum([
          rest,
          asked.height(said),
          between * Math.max(0, choices.length - 1),
          ...choices.flatMap((choice) => [
            frame,
            name.height(choice.label),
            choice.description ? more.height(choice.description) : 0,
          ]),
        ])
    }
    const [message, choice, choices, toggle, input, buttons] = parts as [
      Element,
      Element,
      Element,
      Element,
      Element,
      Element,
    ]
    const messageHeight = line(message)
    const byType = { choice: chosen(choice), choices: chosen(choices) }
    const least = heightOf(find(toggle, "switch"))
    const toggled = textIn(toggle)
    const inputHeight = line(input)
    const end = heightOf(buttons)
    const fieldHeight = (one: Field, words: string) => {
      if ("choices" in one) return byType[one.type](words, one.choices)
      if (one.type !== "boolean") return inputHeight(words)
      const height = toggled.height(one.label)
      return height === undefined ? undefined : Math.max(least, height)
    }
    return ({ message, fields }) => {
      const asked = askedIn(fields)
      const heights = fields.map((one) => fieldHeight(one, asked(one)))
      return sum([around, gap * (fields.length + 1), messageHeight(message), ...heights, end])
    }
  },
}

const answered: Sample<(item: Pick<QuestionItem, "fields" | "answer">) => number | undefined> = {
  node: row({ kind: "question", message: "", fields: [{ ...field, type: "text" }], answer: { sample: WORDS } }),
  read: (el) => {
    const card = find(el, "question")
    const [asked, said] = [textIn(card.querySelector("dt")!), textIn(card.querySelector("dd")!)]
    const gap = px(getComputedStyle(card).rowGap)
    const around = heightOf(card) - asked.drawn - said.drawn
    return ({ fields, answer }) => {
      const lines = answeredOf(fields, answer ?? null)
      if (!lines[0]) return sum([around, asked.height("Question skipped")])
      const heights = lines.flatMap(({ field, text }) => [asked.height(askedOf(field)), text ? said.height(text) : 0])
      return sum([around, gap * (lines.length - 1), ...heights])
    }
  },
}

const help = { reason: "", until: "", place: "Sample", sticker: "monitor", state: "waiting" } as const
const takeover: Sample<(takeover: Pick<ChatTakeover, "task" | "state">) => number | undefined> = {
  node: <TakeoverCard takeover={{ ...help, task: WORDS, note: WORDS }} />,
  read: readTakeover,
}

const PHASE = { id: 1, title: "Sample" }
const workflow: Sample<(phases: number) => number> = {
  node: tool([], {
    workflow: {
      toolCallId: "",
      title: "Sample",
      status: "completed",
      startedAt: 0,
      tokens: 0,
      phases: [PHASE],
      agents: [],
    },
  }),
  read: (el) => {
    const phase = heightOf(find(el, "workflow-phase"))
    const around = heightOf(el) - phase
    return (phases) => around + phases * phase
  },
}

const SAMPLE_APP = { id: "sample", title: "Sample", server: "Sample", input: {} }

export const agentSamples = {
  prompt,
  answer: markdownSample({
    draw: (text) => row({ kind: "text", messageId: null, text }),
    parse: responseBlocksWithPaths,
  }),
  turnEnd: heightSample(<TurnEnd words={[]} />),
  thought: heightSample(row({ kind: "thought", text: "Sample", startedAt: 0, endedAt: 1 })),
  shown: heightSample(row({ kind: "shown", name: "sample.mp4" })),
  /** What is under the picture of a video. */
  videoName: {
    node: row({ kind: "shown", name: "sample.mp4", video: VIDEO }),
    read: (el: Element) => heightOf(find(el, "video-name")),
  },
  info,
  summary: heightSample(row({ kind: "notice", tone: "info", title: "Sample", summary: "done" })),
  failed,
  branched: heightSample(
    row({ kind: "notice", tone: "info", title: "Sample", chat: { id: "sample", title: "Sample" } }),
  ),
  plan,
  line: heightSample(tool([])),
  opens: heightSample(tool(words("Sample"))),
  files,
  /** The plan that was agreed to, or is to be, under its line. */
  agreed: markdownSample({ draw: (text) => tool(words(text), { toolKind: "switch_mode" }), parse: responseBlocks }),
  permission,
  question,
  answered,
  takeover,
  workflow,
  /** An App's card, in a session that draws them (see `AppsContext`): as high whatever it says. */
  app: heightSample(<AppCard app={SAMPLE_APP} />),
  /** What is around an App that runs in the conversation itself. */
  appFrame: heightSample(<InlineAppFrame app={SAMPLE_APP} />),
}

const sizesOf = (pictures: Picture[], density = 1) => pictures.map((picture) => sizeAt(picture, density))

export const agentRowHeight = (
  row: Row,
  width: number,
  by: Readings<typeof agentSamples>,
  /** Apps are drawn as cards (see `AppsContext`). */
  apps: boolean,
): number | undefined => sum([row.above, heightInside(row, width, by, apps), row.ends ? by.turnEnd : 0])

type HeightOf = Readings<typeof agentSamples>["answer"]

/**
 * What was worked out for the answers, at each width: reading their Markdown is most of what opening a chat takes.
 * They are kept by the item, so a chat that is opened again has them, and one that is let go takes them along.
 */
const known = new WeakMap<HeightOf, WeakMap<TimelineItem, number | undefined>>()

function answerHeight(item: TextItem, heightOf: HeightOf): number | undefined {
  const heights = known.get(heightOf) ?? new WeakMap<TimelineItem, number | undefined>()
  known.set(heightOf, heights)
  if (!heights.has(item)) heights.set(item, heightOf(item.text))
  return heights.get(item)
}

function heightInside(
  { item, steps, pictures, nested, time, live, running, fails, density, appHeight }: Row,
  width: number,
  by: Readings<typeof agentSamples>,
  apps: boolean,
): number | undefined {
  if (steps) return by.opens
  switch (item.kind) {
    case "prompt":
      return by.prompt(item, time !== undefined, density)
    case "text":
      return live ? undefined : answerHeight(item, by.answer)
    case "image":
      return madeHeight(
        sizesOf(
          (pictures ?? [item]).map(({ image }) => image),
          density,
        ),
        width,
      )
    case "shown":
      return item.video ? videoHeight(item.video, width) + by.videoName : by.shown
    case "thought":
      return running && item.endedAt === undefined ? undefined : by.thought
    case "plan":
      return by.plan(item.entries)
    case "notice":
      // There is only one, at the end.
      if (fails) return undefined
      if (item.summary) return by.summary
      if (item.chat) return by.branched
      return item.tone === "info" ? by.info(item.title, item.detail) : by.failed(item.title)
    case "question":
      return item.answer === undefined ? by.question(item) : by.answered(item)
    case "takeover":
      // As many lines as the command takes.
      if (item.takeover.terminal?.command !== undefined) return undefined
      return by.takeover({ task: item.takeover.task, state: item.answer ?? "waiting" })
    case "secret":
      return item.answer === undefined ? undefined : by.answered(givenOf(item))
    case "tool": {
      if (item.app && apps) return appHeight === undefined ? by.app : by.appFrame + appHeight
      if (item.workflow) return by.workflow(rowsOfWorkflow(item.workflow).length)
      if (item.card) {
        // As many lines as what is unfolded, or runs, takes.
        if (item.card.open || item.card.command !== undefined) return undefined
        return by.takeover({ task: item.title, state: isAsking(item) ? "waiting" : "done" })
      }
      const { ask, status, toolKind } = item
      if (nested.some(waits)) return undefined
      const asks = ask !== undefined && ask.answer === undefined && status !== "stopped" && status !== "unknown"
      const diffs = item.content.filter((part) => part.type === "diff").length
      const text = textOf(item)
      const command = toolKind === "execute" ? (item.command ?? item.title) : undefined
      const plan = toolKind === "switch_mode" && text !== ""
      const card = asks
        ? by.permission(
            ask.options.map(({ name }) => labelOf(name, command)),
            command,
            command === undefined ? undefined : text,
          )
        : 0
      if (diffs > 0 && !cameToNothing(item)) return asks || plan ? undefined : by.files(diffs)
      if (plan) return sum([by.agreed(text), card])
      const opens = command !== undefined || text !== "" || item.pictures !== undefined || nested.length > 0
      // What it is about is open above the question, unless the card shows it.
      if (asks && opens && command === undefined) return undefined
      return sum([opens ? by.opens : by.line, card])
    }
  }
}
