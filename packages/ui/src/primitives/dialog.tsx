"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import type { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"
import { cn } from "cn"

import { useIsMobile } from "../hooks/use-mobile"
import { Button } from "./button"
import { Drawer, DrawerPanel } from "./drawer"
import { XIcon } from "lucide-react"
import { ownSlot } from "../lib/own-slot"

/**
 * On a phone a drawer from the bottom, on a wide screen a window in the middle. Base UI builds both on one
 * root, so whoever uses it writes it once, and only the content differs.
 */
function Dialog(
  props: Omit<
    DrawerPrimitive.Root.Props,
    "swipeDirection" | "snapPoints" | "snapPoint" | "defaultSnapPoint" | "onSnapPointChange" | "snapToSequentialPoints"
  >,
) {
  return <Drawer {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger {...ownSlot("dialog-trigger", props)} {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/30 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className,
      )}
      {...props}
    />
  )
}

type DialogContentProps = Omit<DialogPrimitive.Popup.Props, "className" | "style" | "render"> & {
  className?: string
  showCloseButton?: boolean
}

function DialogContent(props: DialogContentProps) {
  return (
    <DialogPortal>
      <DialogPanel {...props} />
    </DialogPortal>
  )
}

/**
 * Mounted while the dialog is open, so the shape is chosen as it opens and kept: turning the phone does not
 * swap the panel, which would lose what has been typed in it.
 */
function DialogPanel({ className, children, showCloseButton = true, ...props }: DialogContentProps) {
  const isMobile = useIsMobile()
  const [drawer] = React.useState(isMobile)
  const closeButton = showCloseButton && (
    <DialogPrimitive.Close
      render={
        <Button
          variant="ghost"
          data-corner=""
          className="absolute top-4 right-4 bg-secondary [--control:28px] after:absolute after:-inset-2.5"
          size="icon-sm"
        />
      }
    >
      <XIcon />
      <span className="sr-only">Close</span>
    </DialogPrimitive.Close>
  )
  if (drawer)
    return (
      <DrawerPanel data-dialog="" {...props}>
        <div
          data-slot="dialog-body"
          className={cn(
            // What scrolls up to the handle fades out there. Where a browser cannot tie that to the scrolling, the
            // fade is always there, and no taller than the space above the title.
            "min-h-0 scroll-fade-t overflow-y-auto overscroll-contain [--scroll-fade-reveal:2rem] [--scroll-fade-t-size:1rem] supports-[animation-timeline:scroll()]:[--scroll-fade-t-size:2.5rem]",
            "grid gap-6 p-6 pt-4 pb-(--dialog-foot) text-sm",
            className,
          )}
        >
          {children}
        </div>
        {closeButton}
      </DrawerPanel>
    )
  return (
    <>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-6 rounded-3xl bg-popover p-6 text-sm text-popover-foreground outline-none sm:max-w-md data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
        )}
        {...props}
      >
        {children}
        {closeButton}
      </DialogPrimitive.Popup>
    </>
  )
}

/**
 * What scrolls in a dialog while the rest stays, such as a list under a field. It reaches the dialog's edges, and its
 * content is as far from them as all else. The dialog gives it its height, or it has one of its own. With `data-tall`,
 * for one under a field, the dialog is as high as it can be on a phone, and the keyboard lies over the end of the list.
 */
function DialogScroll({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-scroll"
      className={cn(
        "-mx-6 -mb-(--dialog-foot) min-h-0 overflow-y-auto overscroll-contain px-6 pb-(--dialog-foot)",
        // What scrolls up fades out at its top, only once it does.
        "[--scroll-fade-reveal:1rem] [--scroll-fade-t-size:1rem] supports-[animation-timeline:scroll()]:scroll-fade-t",
        className,
      )}
      {...props}
    />
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-header" className={cn("flex flex-col gap-1.5", className)} {...props} />
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  )
}

/** The foot of a dialog that asks: Cancel, and beside it the verb. Cancel is the way out, so there is no close button. */
function DialogAnswers({ children }: { children: React.ReactNode }) {
  return (
    <div data-slot="dialog-answers" className="grid grid-cols-2 gap-2">
      <DialogPrimitive.Close render={<Button variant="outline" size="lg" />}>Cancel</DialogPrimitive.Close>
      {children}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-heading text-base leading-normal font-medium", className)}
      {...props}
    />
  )
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogAnswers,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogScroll,
  DialogTitle,
  DialogTrigger,
}
