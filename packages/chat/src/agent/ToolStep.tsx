import {
  CodeBlock,
  Terminal,
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceLine,
  TraceSpark,
  TraceTitle,
  useRise,
} from "@veynode/ui"
import { MessageResponse } from "@veynode/ui/markdown"
import type { ToolKind } from "@veynode/protocol"
import { type ReactNode, use } from "react"

import { AppsContext } from "../apps/AppCard"
import { Elapsed } from "../parts/Elapsed"
import { InDialogContext, useLineTab } from "../parts/in-dialog"
import { useKept } from "../parts/kept"
import { FileChange } from "./FileChange"
import { PermissionCard } from "./PermissionCard"
import { pictureId } from "./pictures"
import { MadePictures, type OnPicture } from "./PictureTiles"
import { fileId } from "./rows"
import { aroundFolder, cameToNothing, editsIn, shorten, textOf, wordsOf } from "./steps"
import type { ToolItem } from "./timeline"
import { ThinkingContext } from "./thinking"
import type { OnAnswer } from "./types"
import { useQuiet } from "./use-quiet"
import { useWhole } from "./whole"

export type ToolStepProps = {
  item: ToolItem
  /** The session's folder: paths in it are shown from there. */
  cwd: string
  onAnswer: OnAnswer
  onPicture: OnPicture
  /** It opens in a dialog, unless it waits for the person: see `AgentTranscript`. */
  onSteps?: ((line: string) => void) | undefined
  /** What a subagent said and did, when this call started one. */
  children?: ReactNode
  /** Something in `children` waits for the person. */
  waiting?: boolean | undefined
  /** It is the last thing, and more may come: its line says what goes on, as that of several does (`StepRun`). */
  live?: boolean | undefined
  /** It is over, and the turn goes on: when the last thing came. */
  still?: number | undefined
}

/**
 * One tool call: a line that opens to what came of it, with no icon: its words say what it does, and the light over
 * them that it still runs. After it the line says that the agent thinks, until the next thing comes. Changed files are their diffs instead, a plan to agree to is its text, and what the agent
 * may not do unasked has the question under it.
 */
export function ToolStep(props: ToolStepProps) {
  const { item, cwd, onAnswer, onPicture, onSteps, children, waiting = false, live = false, still } = props
  // Undefined until the person opens or closes it: then a question keeps it open, except one about a
  // command, whose card shows the command.
  const [chosen, setChosen] = useKept<boolean | undefined>(`${item.id} open`, undefined)
  const drawApp = use(AppsContext)
  const inDialog = use(InDialogContext)
  const tabIndex = useLineTab()
  const { ask } = item
  const asks = isAsking(item)
  const onDialog = asks || waiting ? undefined : onSteps
  const edits = editsIn(item)
  const text = textOf(item)
  const plan = item.toolKind === "switch_mode" && text !== ""
  const command = commandOf(item)
  const wanted = !onDialog && (chosen ?? ((asks && command === undefined) || waiting))
  const { calls, open, error } = useWhole(item.id, [item], wanted)
  const quiet = useQuiet(item, still)
  const thinking = use(ThinkingContext)
  const thinks = quiet !== undefined
  const title = thinks ? thinking : wordsOf(item, cwd)
  // The same words move as well when the star before them goes.
  const words = useRise(`${live} ${title}`)
  const about = thinks ? undefined : aroundFolder(title, shorten(item.locations[0]?.path ?? "", cwd))
  const line = (
    <TraceLine {...(still === undefined ? statusOf(item, asks) : { status: "running" as const })}>
      {live && <TraceSpark />}
      {about ? (
        <TraceTitle ref={words} title={title} data-about="">
          <span>{about[0]}</span>
          <span data-slot="step-folder">{about[1]}</span>
          <span>{about[2]}</span>
        </TraceTitle>
      ) : (
        <TraceTitle ref={words}>{title}</TraceTitle>
      )}
      {item.status === "running" && !asks && <Elapsed since={item.startedAt} />}
      {thinks && <Elapsed since={quiet} />}
      {!thinks && outcomeOf(item) && <TraceDescription>{outcomeOf(item)}</TraceDescription>}
      {/* Without motion there is no light over the words. */}
      {item.status === "running" && !asks && (
        <TraceDescription className="hidden motion-reduce:inline">Running</TraceDescription>
      )}
    </TraceLine>
  )
  if (item.app && drawApp) return drawApp(item.app)

  const opens = !plan && (command !== undefined || text !== "" || item.pictures !== undefined || Boolean(children))

  return (
    <div data-slot="tool-step" className="flex w-full max-w-2xl min-w-0 flex-col gap-2 wrap-break-word">
      {edits.length > 0 && !cameToNothing(item) ? (
        edits.map((edit, i) => (
          // Opens for the question, and closes with it.
          <FileChange
            key={`${i} ${asks}`}
            name={`${item.id} ${i} ${asks}`}
            path={shorten(edit.path, cwd)}
            calls={[item]}
            editOf={editAt(i)}
            asks={asks}
            onDialog={onDialog && (() => onDialog(edits.length > 1 ? fileId(item.id, i) : item.id))}
          />
        ))
      ) : (
        <Trace>
          {opens ? (
            <TraceCollapsible
              aria-busy={open !== wanted}
              open={open}
              onOpenChange={() => (onDialog ? onDialog(item.id) : setChosen(!wanted))}
            >
              <TraceCollapsibleTrigger tabIndex={tabIndex} dialog={onDialog !== undefined}>
                {line}
              </TraceCollapsibleTrigger>
              <TraceCollapsibleContent className="flex flex-col gap-2">
                <ToolDetails item={calls[0] ?? item} onPicture={onPicture} error={error}>
                  {children}
                </ToolDetails>
              </TraceCollapsibleContent>
            </TraceCollapsible>
          ) : (
            line
          )}
        </Trace>
      )}
      {plan && (
        <div data-slot="agent-plan-text">
          <MessageResponse>{text}</MessageResponse>
        </div>
      )}
      {/* Over the talk there is no second one: it is answered there. */}
      {ask && asks && !inDialog && (
        <PermissionCard
          ask={ask}
          kind={item.toolKind}
          command={command}
          note={command === undefined ? undefined : text}
          onAnswer={(answer) => onAnswer(ask.requestId, answer)}
        />
      )}
    </div>
  )
}

/** Which of the diffs in a call it is. */
export const editAt =
  (index: number) =>
  ([call]: ToolItem[]) =>
    call && editsIn(call)[index]

export const commandOf = (item: ToolItem) => (item.toolKind === "execute" ? (item.command ?? item.title) : undefined)

/** Its question waits for the person. Nobody waits for the answer once the turn is over. */
export const isAsking = ({ ask, status }: ToolItem) =>
  ask !== undefined && ask.answer === undefined && status !== "stopped" && status !== "unknown"

/** What came of a call: `item` with its long texts, as far as they are here. `children`: as in a `ToolStep`. */
export function ToolDetails({
  item,
  onPicture,
  error,
  children,
}: Pick<ToolStepProps, "item" | "onPicture" | "children"> & {
  /** Why the rest of a long text is not here. */
  error: string | undefined
}) {
  const command = commandOf(item)
  const said = textOf(item)
  const output = item.output ?? said
  const isRunning = item.status === "running"
  const inDialog = use(InDialogContext)
  return (
    <>
      {item.pictures && (
        <MadePictures
          pictures={item.pictures.map((image, i) => ({ id: pictureId(item.id, i), image }))}
          onOpen={onPicture}
        />
      )}
      {command !== undefined && inDialog ? (
        <>
          <CodeBlock code={command} language="sh" label="Command" named />
          {output.trim() !== "" && <Terminal output={output} heading="Output" streaming={isRunning} />}
        </>
      ) : command !== undefined ? (
        <Terminal command={command} output={output} streaming={isRunning} />
      ) : (
        said && <ToolText kind={item.toolKind} text={said} />
      )}
      {error !== undefined && (
        <p className="text-sm text-muted-foreground">This is only the beginning. The rest did not come: {error}</p>
      )}
      {children && <div data-slot="subagent">{children}</div>}
    </>
  )
}

/** A tool's own text is Markdown, except what was read as it is: that has no fence around it. */
function ToolText({ kind, text }: { kind: ToolKind; text: string }) {
  const raw = (kind === "read" || kind === "search") && !text.trimStart().startsWith("```")
  return raw ? <Terminal output={text} /> : <MessageResponse className="text-sm">{text}</MessageResponse>
}

function statusOf(item: ToolItem, asks: boolean) {
  if (item.status === "failed" && item.ask?.answer !== "declined") return { status: "error" as const }
  return item.status === "running" && !asks ? { status: "running" as const } : undefined
}

/** What a line says of its end, when it is not simply done. */
export function outcomeOf(item: ToolItem): string | undefined {
  if (item.ask?.answer === "declined") return "Declined"
  if (item.status === "stopped") return "Stopped"
  if (item.exitCode) return `Exit code ${item.exitCode}`
  return item.status === "failed" ? "Failed" : undefined
}
