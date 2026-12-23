import {
  Confirmation,
  ConfirmationAccepted,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRejected,
  ConfirmationRequest,
  ConfirmationTitle,
} from "@veynode/ui"

import type { ChatApproval } from "../model"
import { SpeakerMark, type ChatSpeaker } from "./SpeakerMark"

export type ApprovalCardProps = {
  id: string
  approval: ChatApproval
  bot: ChatSpeaker
  /** The person answered. The card shows the Bot's reply once `approval.answer` is set. */
  onAnswer?: ((approved: boolean) => void) | undefined
}

/**
 * A question the Bot waits on: its waiting face, the question, how long it has waited, two
 * answers. Once answered the face changes and the Bot says what it will do. Controlled: the
 * answer lives in the model (`approval.answer`).
 */
export function ApprovalCard({ id, approval, bot, onAnswer }: ApprovalCardProps) {
  const { answer } = approval
  return (
    <Confirmation
      approval={answer === undefined ? { id } : { id, approved: answer }}
      state={answer === undefined ? "approval-requested" : "approval-responded"}
      className="w-full max-w-sm"
    >
      <div className="flex items-center gap-2.5">
        <SpeakerMark
          speaker={approval.by ? { sticker: approval.by } : bot}
          mood={answer === undefined ? "waiting" : answer ? "ack" : "done"}
          size={28}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Plain wrapping: its height is worked out before it is drawn. */}
          <ConfirmationTitle className="font-semibold text-wrap text-foreground md:text-wrap">
            {approval.question}
          </ConfirmationTitle>
          <span className="text-sm text-muted-foreground">{approval.detail}</span>
        </div>
        {approval.waited && (
          <ConfirmationRequest>
            <span className="self-start text-sm whitespace-nowrap text-muted-foreground">{approval.waited}</span>
          </ConfirmationRequest>
        )}
      </div>
      {approval.onYes && (
        <ConfirmationAccepted>
          <span className="text-sm text-muted-foreground">{approval.onYes}</span>
        </ConfirmationAccepted>
      )}
      {approval.onNo && (
        <ConfirmationRejected>
          <span className="text-sm text-muted-foreground">{approval.onNo}</span>
        </ConfirmationRejected>
      )}
      <ConfirmationActions className="grid w-full grid-cols-2">
        <ConfirmationAction variant="outline" onClick={() => onAnswer?.(false)}>
          {approval.no}
        </ConfirmationAction>
        <ConfirmationAction onClick={() => onAnswer?.(true)}>{approval.yes}</ConfirmationAction>
      </ConfirmationActions>
    </Confirmation>
  )
}
