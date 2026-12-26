/**
 * @veynode/chat: the chat, drawn from a view model (model.ts), and a coding agent's session, drawn from
 * its log (agent/). Components only take props. Styles: "@veynode/chat/styles.css".
 */
export * from "./model"
export { ChatAction } from "./room/ChatAction"
export { ChatRoom } from "./room/ChatRoom"
export { bringPlace, type PlaceInRow, uncovered, useGoTo } from "./transcript/use-go-to"
export { AgentComposer } from "./agent/AgentComposer"
export { putBack } from "./agent/attachments"
export { useIsPast } from "./agent/use-is-past"
export { AppAsk } from "./agent/AppAsk"
export { wordsThatShine } from "./agent/ultracode"
export { AgentTranscript, type AgentTranscriptProps } from "./agent/AgentTranscript"
export type { RowParts } from "./agent/RowContexts"
export { StepsDialog } from "./agent/StepsDialog"
export { saidOf, tasksOf } from "./agent/background"
export { EditingLine } from "./agent/EditingLine"
export type { SentActions } from "./agent/SentEnd"
export { BackgroundShelf, type Using } from "./agent/BackgroundShelf"
export { type GoalAction, GoalRow, WakeRow } from "./agent/NextRows"
export { contextInWords, limitInWords } from "./agent/usage"
export { TaskRow } from "./agent/TaskRow"
export { type OnSecret, SecretContext } from "./agent/SecretCard"
export { type Takeovers, TakeoversContext } from "./agent/TakeoverStep"
export { openModels, SettingButton } from "./agent/choices"
export { modelNameOf } from "./agent/models"
export {
  type DrawLinkedPicture,
  type DrawPoster,
  type DrawVideo,
  type DrawPicture,
  drawnOver,
  isUnsent,
  type LinkedPicture,
  picturesOf,
  unsentPicturesOf,
} from "./agent/pictures"
export { spent, useSeconds } from "./parts/Elapsed"
export { TakeoverBar } from "./parts/TakeoverBar"
export { AppCard, AppIconContext, AppsContext, ComputerNameContext } from "./apps/AppCard"
export { MentionIconContext } from "./agent/mentions"
export { AppSlot } from "./apps/AppSlot"
export { InlineApp } from "./apps/InlineApp"

// For the trial with Bots and the mockups, which are not in Git.
/** @public */
export { type ChatSpeaker, isAgent, SpeakerMark } from "./parts/SpeakerMark"
/** @public */
export { Composer } from "./composer/Composer"
/** @public */
export { Transcript } from "./transcript/Transcript"
/** @public */
export { ApprovalCard } from "./parts/ApprovalCard"
/** @public */
export { TaskSteps } from "./parts/TaskSteps"
/** @public */
export { EditSteps } from "./parts/EditSteps"
/** @public */
export type { TakeoverAction } from "./parts/TakeoverCard"
