import { typesOnScreen } from "@veynode/keyboard"
import { Composer as Capsule, type ComposerProps as CapsuleProps } from "@veynode/ui"

import { useChatRoom } from "../room/context"

export type ComposerProps = Omit<CapsuleProps, "editorRef" | "typesOnScreen">

/** ui's Composer in a chat: it knows the keyboard, and inside a ChatRoom its words are what a sent bubble rises from. */
export function Composer(props: ComposerProps) {
  return <Capsule {...props} editorRef={useChatRoom()?.editor} typesOnScreen={typesOnScreen} />
}
