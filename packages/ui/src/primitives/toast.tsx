"use client"

import { Toast } from "@base-ui/react/toast"
import { XIcon } from "lucide-react"
import { type ComponentType, type PointerEvent, useRef } from "react"

import { Spinner } from "./spinner"

/** The things a toast can be about, each the name of a sticker. */
type Thing = "cards" | "cloud" | "doc" | "folder" | "laptop" | "picture" | "server" | "terminal"

/** `detail`: a second line, such as the name of the thing. */
type ToastAbout = { sticker?: Thing | undefined; detail?: string | undefined }

type Way = "up" | "left" | "right"

/** `flicked`: where a finger has just sent it. `isBusy`: what it says still goes on. */
type ToastData = Pick<ToastAbout, "sticker"> & { flicked?: Way; isBusy?: boolean }

const manager = Toast.createToastManager<ToastData>()
/** Those that say what went wrong, by their ids. */
const errors = new Set<string>()

/** What went wrong, and in the line below what can be done about it. */
const sentencesOf = (message: string) => /^(.+?)\. (?=[A-Z])(.+)$/s.exec(message)?.slice(1) ?? [message]

/** How long something can be taken back. It waits under the pointer. */
const UNDO_MS = 5000

/** Says for a moment what the person has to know but need not answer. The app has one `Toaster`. */
export const toast = {
  /**
   * Said again while it is still there, it stays longer and does not stand there twice. Without a `detail`, that is
   * what comes after the first sentence.
   */
  error: (message: string, { sticker, detail }: ToastAbout = {}) => {
    const [title, description] = detail === undefined ? sentencesOf(message) : [message, detail]
    const id = `${message} ${detail}`
    errors.add(id)
    const onClose = () => errors.delete(id)
    manager.add({ id, title, description, type: "error", priority: "high", onClose, data: { sticker } })
  },
  /** What went wrong is right now. */
  clearErrors: () => errors.forEach((id) => manager.close(id)),
  /** Something they asked for is done, and nothing on the page shows it. */
  done: (title: string, { sticker, detail }: ToastAbout = {}) => {
    manager.add({ id: `${title} ${detail}`, title, description: detail, data: { sticker } })
  },
  /** Something the person may want done, with the button that does it. */
  offer: (title: string, label: string, onClick: () => void, { sticker, detail }: ToastAbout = {}) => {
    const id = `${title} ${detail}`
    const done = () => {
      manager.close(id)
      onClick()
    }
    const actionProps = { children: label, onClick: done }
    manager.add({ id, title, description: detail, timeout: 15_000, actionProps, data: { sticker } })
  },
  /** Something goes on: it stays until the function that comes back is called, or the person sends it away. */
  busy: (title: string, { sticker, detail }: ToastAbout = {}) => {
    const id = manager.add({ title, description: detail, timeout: 0, data: { sticker, isBusy: true } })
    return () => manager.close(id)
  },
  /**
   * Something is gone, and can still be brought back. `onClose`: the time for that is over, or it was. The function that
   * comes back ends it before. `known`: it takes the place of the one that is there by this id, whose `onClose` is not
   * called.
   */
  undo: (
    title: string,
    onUndo: () => void,
    onClose: () => void,
    { sticker, detail, known }: ToastAbout & { known?: string } = {},
  ) => {
    const undo = () => {
      onUndo()
      manager.close(id)
    }
    const id = manager.add({
      ...(known !== undefined && { id: known }),
      title,
      description: detail,
      type: "undo",
      timeout: UNDO_MS,
      onClose,
      actionProps: { children: "Undo", onClick: undo },
      data: { sticker },
    })
    return () => manager.close(id)
  },
}

type ToasterProps = {
  /** Draws the thing a toast is about: `ToastSticker`. */
  picture: ComponentType<{ sticker: Thing | undefined; failed: boolean }>
}

export function Toaster({ picture }: ToasterProps) {
  return (
    <Toast.Provider toastManager={manager}>
      <Toast.Portal>
        <Toast.Viewport
          data-slot="toaster"
          className="pointer-events-none fixed inset-x-4 top-[calc(12px+var(--stack-safe-top,env(safe-area-inset-top,0px)))] z-(--layer-toast) mx-auto flex max-w-90 flex-col gap-2 outline-none"
        >
          <Toasts picture={picture} />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

/** A push takes 40px. A flick is shorter, but fast: this far at least, and this many px in a millisecond. */
const FLICK = { px: 16, speed: 0.3 }

function flickOf(x: number, y: number, ms: number): Way | undefined {
  const px = Math.max(Math.abs(x), Math.abs(y))
  if (px < FLICK.px || px / ms < FLICK.speed) return undefined
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? "left" : "right"
  return y < 0 ? "up" : undefined
}

function Toasts({ picture: Picture }: ToasterProps) {
  const pressed = useRef<{ x: number; y: number; at: number }>(undefined)
  const press = ({ target, clientX: x, clientY: y, timeStamp: at }: PointerEvent) => {
    pressed.current = target instanceof Element && target.closest("button") ? undefined : { x, y, at }
  }
  const lift = (id: string, data: ToastData | undefined, { clientX, clientY, timeStamp }: PointerEvent) => {
    const from = pressed.current
    pressed.current = undefined
    const flicked = from && flickOf(clientX - from.x, clientY - from.y, timeStamp - from.at)
    if (!flicked) return
    manager.update(id, { data: { ...data, flicked } })
    manager.close(id)
  }
  return Toast.useToastManager<ToastData>().toasts.map((item) => (
    <Toast.Root
      key={item.id}
      toast={item}
      data-slot="toast"
      // Once it is gone nothing can be undone any more. That takes a push, and not one to the side by mistake.
      {...(item.type === "undo"
        ? { swipeDirection: "up" }
        : {
            swipeDirection: ["up", "left", "right"],
            "data-flicked": item.data?.flicked,
            onPointerDown: press,
            onPointerUp: (event: PointerEvent) => lift(item.id, item.data, event),
          })}
    >
      <Toast.Content data-slot="toast-content">
        <Picture sticker={item.data?.sticker} failed={item.type === "error"} />
        <div data-slot="toast-words">
          <Toast.Title data-slot="toast-title" render={<p />} />
          <Toast.Description data-slot="toast-detail" />
        </div>
        {item.data?.isBusy && <Spinner className="mr-1 flex-none text-muted-foreground" />}
        {item.actionProps && <Toast.Action data-slot="toast-action" />}
        {/* What can be undone is there for a moment only, and goes by itself. */}
        {item.type !== "undo" && (
          <Toast.Close data-slot="toast-close" aria-label="Close">
            <XIcon />
          </Toast.Close>
        )}
      </Toast.Content>
    </Toast.Root>
  ))
}
