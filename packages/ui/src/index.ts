/**
 * @veynode/ui: Veynode's design system. Components only take props: no data, no routing.
 * Styles: the app imports the styles.css export once (see README.md).
 */

// Primitives: shadcn/ui on Base UI, in the design language (data-slot on every part).
export * from "./primitives/actions"
export * from "./primitives/alert"
export * from "./primitives/avatar"
export * from "./primitives/badge"
export * from "./primitives/bubble"
export * from "./primitives/button"
export * from "./primitives/card"
export * from "./primitives/checkbox"
export * from "./primitives/collapsible"
export * from "./primitives/context-menu"
export * from "./primitives/dialog"
export * from "./primitives/dropdown-menu"
export * from "./primitives/field"
export * from "./primitives/input"
export * from "./primitives/item"
export * from "./primitives/keycap"
export * from "./primitives/label"
export * from "./primitives/marker"
export * from "./primitives/message"
export * from "./primitives/notice"
export * from "./primitives/picker"
export * from "./primitives/picture-viewer"
export * from "./primitives/popover"
export * from "./primitives/progress"
export * from "./primitives/radio-group"
export * from "./primitives/search-input"
export * from "./primitives/select"
export * from "./primitives/selectable"
export * from "./primitives/selection-bar"
export * from "./primitives/separator"
export * from "./primitives/sheet"
export * from "./primitives/sidebar"
export * from "./primitives/sidebar-resizer"
export * from "./primitives/skeleton"
export * from "./primitives/spinner"
export * from "./primitives/switch"
export * from "./primitives/tabs"
export * from "./primitives/textarea"
export * from "./primitives/toast"
export * from "./primitives/toggle"
export * from "./primitives/tooltip"
export * from "./primitives/trace"

// Objects: stickers and Bot faces.
export * from "./sticker/art"
export { fileSticker } from "./sticker/files"
export { Sticker } from "./sticker/Sticker"
export * from "./sticker/AppSticker"
export { ToastSticker } from "./sticker/ToastSticker"
export * from "./face/avatar"
export * from "./face/look"
export type { Mood } from "./face/screen-face"
export * from "./face/BotFace"
export * from "./face/GroupFace"
export * from "./face/AvatarPicker"

// Diffs: an edit, line by line. And a file.
export * from "./diff/CodeLine"
export * from "./diff/line-diff"
export * from "./diff/DiffView"
export * from "./diff/FileDiff"
export * from "./diff/selected-lines"
export { type Coloured, languageOf, tokensOf, useHighlightedSides } from "./diff/highlight"
export { highlightInWorker } from "./diff/highlight-in-worker"

// The input of a chat.
export * from "./composer/Composer"
export { enterSends } from "./composer/enter-sends"

// Motion: layout, exits and gestures (the rest of the motion language is CSS).
export * from "./motion"

// AI Elements, in Veynode's words and glyphs.
export * from "./ai/types"
export * from "./ai/tool"
export * from "./ai/confirmation"
export * from "./ai/queue"
export * from "./ai/terminal"
export * from "./ai/code-block"
export * from "./ai/context"

export { MOBILE_BREAKPOINT, SmallScreen, useIsMobile, useMediaQuery } from "./hooks/use-mobile"
export { useCopy } from "./hooks/use-copy"
