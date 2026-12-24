import { linkedPicture, type Size } from "@veynode/protocol"
import { Bubble, BubbleContent, Message, MessageContent, RoomPicture, ShiningText } from "@veynode/ui"
import { type DrawLinked, DrawLinkedContext, MessageResponse } from "@veynode/ui/markdown"
import { type CSSProperties, memo, use, useCallback } from "react"

import { ThinkingLine } from "../parts/ThinkingLine"
import { TimeMark } from "../parts/TimeMark"
import { AttachedFile } from "./AttachedFile"
import { FailureCard, NoticeLine } from "./NoticeLine"
import { useKept } from "../parts/kept"
import { columnsOf, rowOf, sizeAt, UNKNOWN } from "./picture-size"
import { DrawLinkedPictureContext, DrawPictureContext, pictureId, shownOf } from "./pictures"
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
import {
  type ImageItem,
  type Picture,
  type PromptItem,
  type TextItem,
  type ThoughtItem,
  type TimelineItem,
  waits,
  isWorkflow,
} from "./timeline"
import { ToolStep } from "./ToolStep"
import { ShiningContext } from "./ultracode"
import type { OnAnswer } from "./types"
import { useBeside } from "./use-background"
import { useDensity } from "./use-density"
import { WorkflowCard } from "./WorkflowCard"

const AGENT = { sticker: "terminal" } as const
export const NONE: TimelineItem[] = []

export type AgentRowProps = Pick<Row, "item" | "nested" | "live" | "running"> & {
  steps?: Row["steps"]
  still?: Row["still"]
  fails?: Row["fails"]
  pictures?: Row["pictures"]
  time?: string | undefined
  cwd: string
  onAnswer: OnAnswer
  /** A picture was pressed, by its id in `picturesOf`. */
  onPicture?: ((id: string) => void) | undefined
  /** A line of steps leads to a dialog: see `AgentTranscript`. */
  onSteps?: ((line: string) => void) | undefined
}

/** One thing in an agent's session. How high it is, is worked out in row-heights.tsx: what changes here may change there. */
export const AgentRow = memo((props: AgentRowProps) => {
  const { item, steps, still, fails, pictures, nested, time, live, running, cwd, onAnswer, onPicture, onSteps } = props
  if (steps)
    return (
      <StepRun id={item.id} steps={steps} live={live} still={still} cwd={cwd} onSteps={onSteps}>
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
                <Answer item={item} live={live} />
              </BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
      )
    case "image":
      return <Made items={pictures ?? [item]} onPicture={onPicture} />
    case "thought":
      return <Thought item={item} streaming={running && item.endedAt === undefined} onSteps={onSteps} />
    case "plan":
      return <PlanList entries={item.entries} running={running} />
    case "question":
      return <QuestionCard item={item} onAnswer={onAnswer} />
    case "takeover":
      return <TakeoverStep item={item} onAnswer={onAnswer} />
    case "secret":
      return <SecretCard item={item} onAnswer={onAnswer} />
    case "notice":
      return fails ? <FailureCard item={item} /> : <NoticeLine item={item} />
    case "tool":
      if (isWorkflow(item)) return <WorkflowCard item={item} onSteps={onSteps} />
      return (
        <ToolStep item={item} cwd={cwd} onAnswer={onAnswer} onSteps={onSteps} waiting={nested.some(waits)}>
          {nested.length > 0 && <Nested {...{ nested, live, running, cwd, onAnswer, onPicture, onSteps }} />}
        </ToolStep>
      )
  }
})
AgentRow.displayName = "AgentRow"

/** What a subagent did, one after the other. */
export function Nested({ nested, live, ...row }: Omit<AgentRowProps, "item">) {
  return nested.map((step) => (
    <AgentRow key={step.id} {...row} item={step} nested={NONE} live={live && step === nested.at(-1)} />
  ))
}

function Answer({ item: { text, sizes }, live }: { item: TextItem; live: boolean }) {
  const draw = use(DrawLinkedPictureContext)
  const drawLinked = useCallback<DrawLinked>(
    (address, name) => {
      const path = linkedPicture(address)
      const told = path === undefined ? undefined : sizes?.[path]
      return draw && path !== undefined && told !== undefined ? draw({ path, address, name, told }) : undefined
    },
    [draw, sizes],
  )
  return (
    <DrawLinkedContext value={drawLinked}>
      <MessageResponse streaming={live} paths>
        {text}
      </MessageResponse>
    </DrawLinkedContext>
  )
}

export const secondsOf = ({ startedAt, endedAt = startedAt }: ThoughtItem) =>
  Math.max(1, Math.round((endedAt - startedAt) / 1000))

type ThoughtProps = Pick<AgentRowProps, "onSteps"> & { item: ThoughtItem; streaming: boolean }

function Thought({ item, streaming, onSteps }: ThoughtProps) {
  const [open, setOpen] = useKept(`${item.id} open`, false)
  const word = use(ThinkingContext)
  return (
    <ThinkingLine
      bot={AGENT}
      thought={{ seconds: secondsOf(item), text: item.text }}
      still={streaming ? { word, since: item.startedAt } : undefined}
      beside={useBeside(item.id, streaming)}
      open={open && !onSteps}
      onOpenChange={onSteps ? () => onSteps(item.id) : setOpen}
      dialog={onSteps !== undefined}
    />
  )
}

function Prompt({ item, time, onPicture }: Pick<AgentRowProps, "time" | "onPicture"> & { item: PromptItem }) {
  const [open, setOpen] = useKept(`${item.id} open`, false)
  const shining = use(ShiningContext)
  return (
    <div>
      {time && <TimeMark>{time}</TimeMark>}
      <Message align="end">
        <MessageContent className="items-end gap-2">
          {item.images.length > 0 && (
            <div data-slot="sent-pictures" data-several={item.images.length > 1 || undefined}>
              {item.images.map((image, i) => (
                <Picture key={i} id={pictureId(item.id, i)} image={image} onOpen={onPicture} />
              ))}
            </div>
          )}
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
                <div className="whitespace-pre-wrap">
                  <ShiningText text={open ? item.text : (item.short ?? item.text)} words={shining} />
                </div>
                {item.short !== undefined && <ShowMore open={open} onOpenChange={setOpen} />}
              </BubbleContent>
            </Bubble>
          )}
        </MessageContent>
      </Message>
    </div>
  )
}

/** What the agent shows as pictures by themselves, not in its words. */
function Made({ items, onPicture }: Pick<AgentRowProps, "onPicture"> & { items: ImageItem[] }) {
  const density = useDensity()
  const { ratios, height } = rowOf(items.map(({ image }) => sizeAt(image, density)))
  const isGrid = items.length > 2
  const layout = isGrid ? { "--columns": columnsOf(items.length) } : { "--tile-height": height }
  return (
    <div data-slot="made-pictures">
      <div data-grid={isGrid || undefined} style={layout as CSSProperties}>
        {items.map(({ id, image }, i) => (
          <Picture
            key={id}
            id={pictureId(id)}
            image={image}
            unknown={UNKNOWN.made}
            style={isGrid ? undefined : { aspectRatio: ratios[i] }}
            onOpen={onPicture}
          />
        ))}
      </div>
    </div>
  )
}

type PictureProps = {
  id: string
  image: Picture
  /** Its size, if nobody knows it. */
  unknown?: Size
  style?: CSSProperties | undefined
  onOpen: AgentRowProps["onPicture"]
}

/** One in a tile. How they stand beside each other is in styles.css, and how high that is in picture-size.ts. */
function Picture({ id, image, unknown = UNKNOWN.sent, style, onOpen }: PictureProps) {
  const size = sizeAt(image, useDensity()) ?? unknown
  const draw = use(DrawPictureContext)
  const room = { alt: "Picture", size }
  return (
    <button
      type="button"
      data-slot="picture-tile"
      data-picture={id}
      aria-label="Open the picture"
      style={style}
      onClick={() => onOpen?.(id)}
    >
      {image.named && draw ? draw(image.named, room) : <RoomPicture {...room} src={shownOf(image).src} />}
    </button>
  )
}
