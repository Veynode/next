import "./chat-rows.css"

/**
 * For the list of chats and for its skeleton: they are as high, so nothing moves when the chats come. The 2px under a
 * folder are its own too, or the hand would blink to an arrow there.
 */
export const FOLDER_ROW =
  "relative flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-sm md:after:absolute md:after:inset-x-0 md:after:top-full md:after:h-0.5 max-md:h-11 max-md:rounded-xl max-md:text-base"
/** As wide as the icons of the rows above, which are larger on a phone, and with the icon in the middle. */
export const ROW_ICON = "grid w-6 flex-none place-items-center max-md:w-8"
/**
 * The space between two chats is in their rows, half of it on either side: a list only knows whole rows. On a phone they
 * are the rows of a card, by `data-chat-row`.
 */
export const CHAT_ROW = "py-px"
/** The chats of a folder begin where its row ends, and the next folder further below them. */
export const FOLDER_CHATS = "pt-0.5 pb-3.5"
