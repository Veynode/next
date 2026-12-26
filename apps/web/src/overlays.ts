import { createElement } from "react"

import { RenameDialog } from "./features/agents/RenameDialog"
import { later, WaitingDialog } from "./shell/later"

const WAITING = createElement(WaitingDialog)
const WAITING_PAGES = createElement(WaitingDialog, { pages: true })

/** The overlays there are, by their name in the address. Each draws its own `DialogTitle`. */
export const overlays = {
  "add-agent": {
    view: later(async () => (await import("./features/settings/AddAgentDialog")).AddAgentDialog, WAITING),
  },
  "add-folder": {
    view: later(async () => (await import("./features/agents/AddFolderDialog")).AddFolderDialog, WAITING),
  },
  "agent-sign-in": {
    view: later(async () => (await import("./features/agents/AgentSignInDialog")).AgentSignInDialog, WAITING),
  },
  answer: { view: later(async () => (await import("./features/agents/AnswerDialog")).AnswerDialog, WAITING) },
  "app-microphone": {
    view: later(async () => (await import("./features/bench/AppMicrophoneDialog")).AppMicrophoneDialog, WAITING),
  },
  archived: { view: later(async () => (await import("./features/agents/ArchivedDialog")).ArchivedDialog, WAITING) },
  "brave-push": {
    view: later(async () => (await import("./features/settings/BravePushDialog")).BravePushDialog, WAITING),
  },
  chat: { view: later(async () => (await import("./features/agents/SessionDialog")).SessionDialog, WAITING) },
  "chat-agent": { view: later(async () => (await import("./features/agents/AgentDialog")).AgentDialog, WAITING) },
  computer: {
    view: later(async () => (await import("./features/settings/ComputerDialog")).ComputerDialog, WAITING),
  },
  "computer-icon": {
    view: later(async () => (await import("./features/settings/ComputerIconDialog")).ComputerIconDialog, WAITING),
  },
  "computer-name": {
    view: later(async () => (await import("./features/settings/ComputerNameDialog")).ComputerNameDialog, WAITING),
  },
  "delete-account": {
    view: later(async () => (await import("./features/settings/DeleteAccountDialog")).DeleteAccountDialog, WAITING),
  },
  "delete-chat": { view: later(async () => (await import("./features/agents/DeleteDialog")).DeleteDialog, WAITING) },
  "desktop-clipboard": {
    view: later(async () => (await import("./features/desktop/ClipboardDialog")).ClipboardDialog, WAITING),
  },
  "desktop-guide": { view: later(async () => (await import("./features/desktop/GuideDialog")).GuideDialog, WAITING) },
  "desktop-shortcuts": {
    view: later(async () => (await import("./features/desktop/ShortcutsDialog")).ShortcutsDialog, WAITING),
  },
  "file-media": {
    view: later(async () => (await import("./features/bench/file/FileMedia")).FileMediaOverlay, null),
    bare: true,
  },
  "file-picture": {
    view: later(async () => (await import("./features/bench/file/FilePicture")).FilePictureOverlay, null),
    paged: true,
    bare: true,
  },
  "disk-access": {
    view: later(async () => (await import("./features/settings/DiskAccessDialog")).DiskAccessDialog, WAITING),
  },
  folder: { view: later(async () => (await import("./features/agents/FolderDialog")).FolderDialog, WAITING) },
  history: { view: later(async () => (await import("./features/agents/HistoryDialog")).HistoryDialog, WAITING) },
  install: { view: later(async () => (await import("./features/settings/InstallDialog")).InstallDialog, WAITING) },
  link: { view: later(async () => (await import("./features/bench/LinkMenu")).LinkDialog, WAITING) },
  "move-tab": { view: later(async () => (await import("./features/agents/MoveTabDialog")).MoveTabDialog, WAITING) },
  passkey: {
    view: later(async () => (await import("./features/settings/PasskeyDialog")).PasskeyDialog, WAITING),
  },
  password: {
    view: later(async () => (await import("./features/settings/PasswordDialog")).PasswordDialog, WAITING),
  },
  phone: { view: later(async () => (await import("./features/settings/PhoneDialog")).PhoneDialog, WAITING) },
  picture: {
    view: later(async () => (await import("./features/bench/chat/PictureOverlay")).PictureOverlay, null),
    paged: true,
    bare: true,
  },
  "recovery-code": {
    view: later(async () => (await import("./features/settings/RecoveryCodeDialog")).RecoveryCodeDialog, WAITING),
  },
  "remove-device": {
    view: later(async () => (await import("./features/settings/RemoveDeviceDialog")).RemoveDeviceDialog, WAITING),
  },
  rename: { view: RenameDialog },
  report: { view: later(async () => (await import("./features/agents/ReportDialog")).ReportDialog, WAITING) },
  search: { view: later(async () => (await import("./features/agents/SearchDialog")).SearchDialog, WAITING) },
  "send-later": {
    view: later(async () => (await import("./features/bench/chat/SendLaterDialog")).SendLaterDialog, WAITING),
  },
  server: { view: later(async () => (await import("./features/settings/ServerDialog")).ServerDialog, WAITING) },
  "server-client": {
    view: later(async () => (await import("./features/settings/ServerDialog")).ServerClientDialog, WAITING),
  },
  "server-edit": {
    view: later(async () => (await import("./features/settings/ServerDialog")).EditServerDialog, WAITING),
  },
  settings: {
    view: later(async () => (await import("./features/settings/SettingsDialog")).SettingsDialog, WAITING_PAGES),
    paged: true,
  },
  shortcuts: {
    view: later(async () => (await import("./features/settings/ShortcutsDialog")).ShortcutsDialog, WAITING),
  },
  smooth: { view: later(async () => (await import("./features/settings/SmoothDialog")).SmoothDialog, WAITING) },
  steps: { view: later(async () => (await import("./features/bench/chat/StepsOverlay")).StepsOverlay, WAITING) },
  "store-app": { view: later(async () => (await import("./features/store/StoreAppDialog")).StoreAppDialog, WAITING) },
  tab: { view: later(async () => (await import("./features/bench/TabDialog")).TabDialog, WAITING) },
  "delete-task": {
    view: later(async () => (await import("./features/scheduled/DeleteTaskDialog")).DeleteTaskDialog, WAITING),
  },
  task: { view: later(async () => (await import("./features/scheduled/TaskDialog")).TaskDialog, WAITING) },
  store: {
    view: later(async () => (await import("./features/store/StoreDialog")).StoreDialog, WAITING_PAGES),
    paged: true,
  },
  "store-agent": {
    view: later(async () => (await import("./features/store/StoreAgentDialog")).StoreAgentDialog, WAITING),
  },
  tabs: { view: later(async () => (await import("./features/bench/grid/TabsOverlay")).TabsOverlay, null), bare: true },
  update: { view: later(async () => (await import("./features/settings/UpdateDialog")).UpdateDialog, WAITING) },
  "terminal-icon": {
    view: later(async () => (await import("./features/agents/TerminalIconDialog")).TerminalIconDialog, WAITING),
  },
}
