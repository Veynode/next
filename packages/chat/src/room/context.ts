import { createContext, useContext, type RefObject } from "react"

/**
 * What a ChatRoom shares with what it holds: the composer's words, so a sent message knows where
 * to rise from, and `fit`, which gives the transcript the composer's height as it is now. Outside a room it is null and messages simply do not lift.
 */
export type ChatRoomContextValue = { editor: RefObject<HTMLTextAreaElement | null>; fit: () => void }

export const ChatRoomContext = createContext<ChatRoomContextValue | null>(null)

export const useChatRoom = () => useContext(ChatRoomContext)
