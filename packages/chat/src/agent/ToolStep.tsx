import {
  Terminal,
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceLine,
  TraceTitle,
  useRise,
} from "@veynode/ui"
import { MessageResponse } from "@veynode/ui/markdown"
import type { ToolKind } from "@veynode/protocol"
import { type ReactNode, use } from "react"

import { AppsContext } from "../apps/AppCard"
import { Elapsed } from "../parts/Elapsed"
import { useKept } from "../parts/kept"
import { FileChange } from "./FileChange"
import { PermissionCard } from "./PermissionCard"
import { editsIn, shorten, textOf } from "./steps"
import type { ToolItem } from "./timeline"
import type { OnAnswer } from "./types"
import { useWhole } from "./whole"

export type ToolStepProps = {
  item: ToolItem
  /** The session's folder: paths in it are shown from there. */
  cwd: string
  onAnswer: OnAnswer
  /** What a subagent said and did, when this call started one. */
  children?: ReactNode
  /** Something in `children` waits for the person. */
  waiting?: boolean | undefined
}

/**
 * One tool call: a line that opens to what came of it, with no icon: its words say what it does, and the light over
 * them that it still runs. Changed files are their diffs instead, a plan to agree to is its text, and what the agent
 * may not do unasked has the question under it.
 */
export function ToolStep({ item, cwd, onAnswer, children, waiting = false }: ToolStepProps) {
  // Undefined until the person opens or closes it: then a question keeps it open, except one about a
  // command, whose card shows the command.
  const [chosen, setChosen] = useKept<boolean | undefined>(`${item.id} open`, undefined)
  const drawApp = use(AppsContext)
  const { ask } = item
  const asks = ask !== undefined && ask.answer === undefined && item.status !== "stopped" && item.status !== "unknown"
  const edits = editsIn(item)
  const text = textOf(item)
  const plan = item.toolKind === "switch_mode" && text !== ""
  const command = item.toolKind === "execute" ? (item.command ?? item.title) : undefined
  const wanted = chosen ?? ((asks && command === undefined) || waiting)
  const {
    calls: [whole = item],
    open,
    error,
  } = useWhole(item.id, [item], wanted)
  const said = textOf(whole)

  const details = (
    <>
      {command !== undefined ? (
        <Terminal command={command} output={whole.output ?? said} streaming={item.status === "running"} />
      ) : (
        said && <ToolText kind={item.toolKind} text={said} />
      )}
      {error !== undefined && (
        <p className="text-sm text-muted-foreground">This is only the beginning. The rest did not come: {error}</p>
      )}
      {children}
    </>
  )
  const title = shorten(item.title, cwd)
  const words = useRise(title)
  const line = (
    <TraceLine {...statusOf(item, asks)}>
      <TraceTitle ref={words}>{title}</TraceTitle>
      {item.status === "running" && !asks && <Elapsed since={item.startedAt} />}
      {outcome(item) && <TraceDescription>{outcome(item)}</TraceDescription>}
      {/* Without motion there is no light over the words. */}
      {item.status === "running" && !asks && (
        <TraceDescription className="hidden motion-reduce:inline">Running</TraceDescription>
      )}
    </TraceLine>
  )
  if (item.app && drawApp) return drawApp(item.app)

  const opens = !plan && (command !== undefined || text !== "" || Boolean(children))

  return (
    <div data-slot="tool-step" className="flex w-full max-w-2xl min-w-0 flex-col gap-2 wrap-break-word">
      {edits.length > 0 && item.status !== "failed" ? (
        edits.map((edit, i) => (
          // Opens for the question, and closes with it.
          <FileChange
            key={`${i} ${asks}`}
            name={`${item.id} ${i} ${asks}`}
            path={shorten(edit.path, cwd)}
            calls={[item]}
            editOf={([call]) => call && editsIn(call)[i]}
            open={asks}
          />
        ))
      ) : (
        <Trace>
          {opens ? (
            <TraceCollapsible aria-busy={open !== wanted} open={open} onOpenChange={() => setChosen(!wanted)}>
              <TraceCollapsibleTrigger tabIndex={-1} className="">
                {line}
              </TraceCollapsibleTrigger>
              <TraceCollapsibleContent className="ml-0 flex flex-col gap-2">{details}</TraceCollapsibleContent>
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
      {ask && asks && (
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
function outcome(item: ToolItem): string | undefined {
  if (item.ask?.answer === "declined") return "Declined"
  if (item.status === "stopped") return "Stopped"
  if (item.exitCode) return `Exit code ${item.exitCode}`
  return item.status === "failed" ? "Failed" : undefined
}
