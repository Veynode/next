import { Bubble, BubbleContent, Marker, MarkerContent, Message, MessageContent } from "@veynode/ui"
import { MessageResponse } from "@veynode/ui/markdown"
import { memo, use, useMemo } from "react"

import { ThinkingLine } from "../parts/ThinkingLine"
import { TimeMark } from "../parts/TimeMark"
import { AttachedFile } from "./AttachedFile"
import { useKept } from "../parts/kept"
import { drawnSize } from "./picture-size"
import { DrawPictureContext, pictureId, shownOf } from "./pictures"
import { PlanList } from "./PlanList"
import { QuestionCard } from "./QuestionCard"
import type { Row } from "./rows"
import { SecretCard } from "./SecretCard"
import { SentCommand } from "./SentCommand"
import { SentTextPart } from "./SentTextPart"
import { ShowMore } from "./ShowMore"
import { StepRun } from "./StepRun"
import { TakeoverStep } from "./TakeoverStep"
import { ThinkingContext } from "./thinking"
import { type Picture, type PromptItem, type ThoughtItem, type TimelineItem, waits } from "./timeline"
import { ToolStep } from "./ToolStep"
import type { OnAnswer } from "./types"

const AGENT = { sticker: "terminal" } as const
export const NONE: TimelineItem[] = []

export type AgentRowProps = Pick<Row, "item" | "nested" | "live" | "running"> & {
  steps?: Row["steps"]
  still?: Row["still"]
  time?: string | undefined
  cwd: string
  onAnswer: OnAnswer
  /** A picture was pressed, by its id in `picturesOf`. */
  onPicture?: ((id: string) => void) | undefined
}

/** One thing in an agent's session. How high it is, is worked out in row-heights.tsx: what changes here may change there. */
export const AgentRow = memo((props: AgentRowProps) => {
  const { item, steps, still, nested, time, live, running, cwd, onAnswer, onPicture } = props
  if (steps)
    return (
      <StepRun id={item.id} steps={steps} live={live} still={still} cwd={cwd}>
        {(step) => (
          <AgentRow {...step} live={false} running={running} cwd={cwd} onAnswer={onAnswer} onPicture={onPicture} />
        )}
      </StepRun>
    )
  switch (item.kind) {
    case "prompt":
      return <Prompt item={item} time={time} onPicture={onPicture} />
    case "text":
      return (
        <Message align="start">
          <MessageContent>
            <Bubble variant="ghost" className="w-full">
              <BubbleContent className="w-full">
                <MessageResponse streaming={live}>{item.text}</MessageResponse>
              </BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
      )
    case "image":
      return <Picture id={pictureId(item.id)} image={item.image} onOpen={onPicture} />
    case "thought":
      return <Thought item={item} streaming={running && item.endedAt === undefined} />
    case "plan":
      return <PlanList entries={item.entries} running={running} />
    case "question":
      return <QuestionCard item={item} onAnswer={onAnswer} />
    case "takeover":
      return <TakeoverStep item={item} onAnswer={onAnswer} />
    case "secret":
      return <SecretCard item={item} onAnswer={onAnswer} />
    case "notice":
      return (
        <Marker data-tone={item.tone} className="text-sm">
          <MarkerContent className={item.tone === "error" ? "whitespace-pre-wrap text-destructive" : undefined}>
            {item.title}
            {item.detail && <span className="block opacity-80">{item.detail}</span>}
          </MarkerContent>
        </Marker>
      )
    case "tool":
      return (
        <ToolStep item={item} cwd={cwd} onAnswer={onAnswer} waiting={nested.some(waits)}>
          {nested.length > 0 &&
            nested.map((step) => (
              <AgentRow
                key={step.id}
                item={step}
                nested={NONE}
                live={live && step === nested.at(-1)}
                running={running}
                cwd={cwd}
                onAnswer={onAnswer}
                onPicture={onPicture}
              />
            ))}
        </ToolStep>
      )
  }
})
AgentRow.displayName = "AgentRow"

function Thought({ item, streaming }: { item: ThoughtItem; streaming: boolean }) {
  const [open, setOpen] = useKept(`${item.id} open`, false)
  const word = use(ThinkingContext)
  const seconds = Math.max(1, Math.round(((item.endedAt ?? item.startedAt) - item.startedAt) / 1000))
  return (
    <ThinkingLine
      bot={AGENT}
      thought={{ seconds, text: item.text }}
      still={streaming ? { word, since: item.startedAt } : undefined}
      open={open}
      onOpenChange={setOpen}
    />
  )
}

function Prompt({ item, time, onPicture }: Pick<AgentRowProps, "time" | "onPicture"> & { item: PromptItem }) {
  const [open, setOpen] = useKept(`${item.id} open`, false)
  return (
    <div>
      {time && <TimeMark>{time}</TimeMark>}
      <Message align="end">
        <MessageContent className="items-end gap-2">
          {item.images.map((image, i) => (
            <Picture key={i} id={pictureId(item.id, i)} image={image} onOpen={onPicture} />
          ))}
          {item.files.map(({ opens, ran, ...sent }, i) =>
            ran ? (
              <SentCommand key={i} id={`${item.id} ${i}`} {...ran} />
            ) : opens ? (
              <SentTextPart key={i} id={`${item.id} ${i}`} name={sent.name} {...opens} />
            ) : (
              <AttachedFile key={i} {...sent} className="bg-muted py-2 pr-4 pl-2.5" />
            ),
          )}
          {item.text && (
            <Bubble align="end">
              <BubbleContent>
                <div className="whitespace-pre-wrap">{open ? item.text : (item.short ?? item.text)}</div>
                {item.short !== undefined && <ShowMore open={open} onOpenChange={setOpen} />}
              </BubbleContent>
            </Bubble>
          )}
        </MessageContent>
      </Message>
    </div>
  )
}

function Picture({ id, image, onOpen }: { id: string; image: Picture; onOpen: AgentRowProps["onPicture"] }) {
  const { width, height } = useMemo(() => drawnSize(image), [image])
  const draw = use(DrawPictureContext)
  const img = {
    alt: "Attached",
    // Its room is there before the picture is.
    style: { width, aspectRatio: `${width} / ${height}`, borderRadius: "inherit" },
    // Not a border: it would take from the picture's own room.
    className: "block max-w-full object-contain outline -outline-offset-1 outline-border",
  }
  return (
    <button
      type="button"
      data-picture={id}
      aria-label="Open the picture"
      style={{ borderRadius: Math.min(16, height / 4) }}
      className="block max-w-full outline-none"
      onClick={() => onOpen?.(id)}
    >
      {image.named && draw ? draw(image.named, img) : <img {...img} src={shownOf(image).src} />}
    </button>
  )
}
