import type { Answer, PermissionOption, ToolKind } from "@veynode/protocol"
import { CodeBlock, Confirmation, ConfirmationAction, ConfirmationActions, ConfirmationTitle } from "@veynode/ui"

import { labelOf } from "./option-label"
import type { Ask } from "./timeline"

const questions: Partial<Record<ToolKind, string>> = {
  execute: "Run this command?",
  edit: "Make this change?",
  delete: "Delete this?",
  move: "Move this?",
  fetch: "Open this address?",
  switch_mode: "Go ahead with this plan?",
}

/** What the agent may not do unasked: the question, the command if it is one, and every answer the agent offers. */
export function PermissionCard({
  ask,
  kind,
  command,
  note,
  onAnswer,
}: {
  ask: Ask
  kind: ToolKind
  /** The command it asks to run. */
  command?: string | undefined
  /** What the agent says the command is for. */
  note?: string | undefined
  onAnswer: (answer: Answer) => void
}) {
  const main = ask.options.find(({ kind }) => kind === "allow_once") ?? ask.options[0]
  const button = (option: PermissionOption) => (
    <ConfirmationAction
      key={option.optionId}
      data-wide
      variant={option === main ? "default" : "outline"}
      className="h-auto w-full justify-start max-md:[--control:44px] py-1.5 text-left wrap-anywhere whitespace-normal"
      title={option.name}
      onClick={() => onAnswer({ kind: "option", optionId: option.optionId })}
    >
      {labelOf(option.name, command)}
    </ConfirmationAction>
  )
  return (
    <Confirmation approval={{ id: ask.requestId }} state="approval-requested" className="w-full max-w-sm">
      <div className="flex items-center gap-2">
        <span data-state-dot="waiting" className="shrink-0" />
        <ConfirmationTitle className="font-semibold text-foreground">
          {questions[kind] ?? "Allow this?"}
        </ConfirmationTitle>
      </div>
      {note && <p className="w-full text-sm wrap-anywhere text-muted-foreground">{note}</p>}
      {command && <CodeBlock code={command} language="sh" label="Command" className="w-full" />}
      <ConfirmationActions className="flex w-full flex-col gap-1.5">{ask.options.map(button)}</ConfirmationActions>
    </Confirmation>
  )
}
