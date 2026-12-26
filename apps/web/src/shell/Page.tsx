import type { ReactNode } from "react"
import { LonePage, PageScroll, useMode, usePage } from "@veynode/navigation/react"
import { ChevronLeft } from "lucide-react"
import { Button, type StickerKind, ToastSticker } from "@veynode/ui"

import { Lost, LostButton } from "./Lost"

type PageProps = {
  children: ReactNode
  /** In place of the route's: the name of what the page is about. */
  title?: string | undefined
  /** The content says itself what the page is. */
  untitled?: boolean
  /** What can be done with the page: one button, at the end of its title. */
  action?: ReactNode
  /** Its content is in columns once it has 56rem, and then up to 70rem broad. */
  broad?: boolean
  /** What scrolls fades out under its title, as a talk does: there is no line. */
  over?: boolean
}

/**
 * A page: its content, which scrolls below its title bar. That does not stick to the top of what scrolls: Safari fills
 * the status bar with the colour of what does, and leaves it so when a dialog or a picture covers the page.
 */
export function Page({ children, title, untitled = false, action, broad = false, over = false }: PageProps) {
  const { entry, backTo, goBack } = usePage()
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-background">
      <TitleBar
        title={untitled ? undefined : (title ?? entry.title)}
        broad={broad}
        over={over}
        onBack={backTo && goBack}
      >
        {action}
      </TitleBar>
      <PageScroll className="flex flex-col">{children}</PageScroll>
    </div>
  )
}

type TitleBarProps = {
  title: string | undefined
  /** Before the title: whose page it is. */
  icon?: ReactNode
  onBack: (() => void) | undefined
  /** The page has no column: what is in it goes from edge to edge. */
  wide?: boolean
  /** As a `Page` has it. */
  broad?: boolean
  /** It lies over a talk, which fades out under it: it has no ground and no line. */
  over?: boolean
  /** The title is pressed: to change it. */
  onTitle?: (() => void) | undefined
  /** In place of the title while it is changed: its field. */
  field?: ReactNode
  /** At the end of the column: what can be done with the page, its buttons. */
  children?: ReactNode
}

/** The way back on a phone. */
export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon" className="flex-none" aria-label="Back" onClick={onClick}>
      <ChevronLeft className="size-[22px]" />
    </Button>
  )
}

/**
 * One line over the page's column, with the way back on a phone. A rule parts it from what scrolls below it. The title
 * has it to itself: where a talk works, its folder and its computer, is in its Details.
 */
export function TitleBar(props: TitleBarProps) {
  const { title, icon, onBack, wide = false, broad = false, over = false, onTitle, field, children } = props
  const phone = useMode() === "stack"
  return (
    <header
      data-over-talk={over ? "" : undefined}
      // Beside the keyboard on a phone on its side there is room for the words, and for nothing else.
      className={`flex-none px-4 ${broad ? "@container" : ""} pt-[var(--stack-inset-top,0px)] in-data-stack-tight:not-focus-within:hidden ${over ? "" : "bg-background"} ${over || title === undefined ? "" : "border-b"}`}
    >
      <div
        className={`mx-auto flex h-(--title-bar) w-full ${wide ? "" : "max-w-3xl"} ${broad ? "@[54rem]:max-w-[70rem]" : ""} items-center gap-2`}
      >
        {phone && onBack && (
          // Its arrow stands at the column's edge.
          <div className="-ml-2 flex flex-none">
            <BackButton onClick={onBack} />
          </div>
        )}
        {title !== undefined && (
          // Over cards, in line with their words. With an icon it is a talk's, whose words are at the column's edge.
          <div className={`flex min-w-0 items-center gap-2 ${icon ? "" : "md:pl-3"} ${broad ? "@[54rem]:pl-1" : ""}`}>
            {icon}
            <h1
              className={`min-w-0 text-sm font-semibold max-md:text-base ${field ? "flex items-center gap-1" : onTitle ? "" : "truncate"}`}
            >
              {field ? (
                field
              ) : onTitle ? (
                // Its shade is wider than the words, which stay where they are.
                <button
                  type="button"
                  title="Rename"
                  className="-mx-1 block max-w-[calc(100%+8px)] truncate rounded-sm px-1 py-1 outline-none hover:bg-muted max-md:py-2.5"
                  onClick={onTitle}
                >
                  {title}
                </button>
              ) : (
                title
              )}
            </h1>
          </div>
        )}
        {children && (
          // The last glyph ends where the column does, and the composer under it.
          <div className="-mr-2 ml-auto flex flex-none items-center gap-1 max-md:-mr-3">{children}</div>
        )}
      </div>
    </header>
  )
}

type EmptyProps = {
  title: string
  /** What comes of it, or what to do, where the title does not say. */
  detail?: string | undefined
  /** What it is about. Without one it is a quiet line: in a list, for a search, or for what is only there for a moment. */
  sticker?: StickerKind | undefined
  /** `failed`: something went wrong with it. `gone`: it is away, or not there any more. */
  state?: "failed" | "gone" | undefined
  /** It is all there is on a whole page, not in a tab. */
  main?: boolean
  children?: ReactNode
}

/** Nothing here: what it is about, one line, and what there is to do about it, in the middle of what can be seen. */
export function Empty({ title, detail, sticker, state, main = false, children }: EmptyProps) {
  const failed = state === "failed"
  const hasPicture = sticker !== undefined || failed
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center text-sm text-muted-foreground">
      {hasPicture && (
        <div className={`[--ground:var(--background)] ${state === "gone" ? "opacity-50 grayscale" : ""}`}>
          <ToastSticker sticker={sticker} failed={failed} size={main ? 88 : 56} />
        </div>
      )}
      <div className="flex max-w-sm flex-col gap-1">
        <p className={hasPicture ? `font-medium text-balance text-foreground ${main ? "text-xl" : "text-base"}` : ""}>
          {title}
        </p>
        {detail && <p className="text-balance">{detail}</p>}
      </div>
      {children}
    </div>
  )
}

/** In place of a page that threw. The pages around it go on. */
export function PageError({ reset }: { reset: () => void }) {
  return (
    <Page untitled>
      <Lost mood="failed" title="This page stopped working">
        <LostButton onClick={reset}>Try again</LostButton>
      </Lost>
    </Page>
  )
}

/** In place of the whole app, when what threw was no page. There is no stack here, so nowhere to go: it starts again. */
export function AppError({ reset }: { reset: () => void }) {
  return (
    <LonePage
      role="main"
      className="flex bg-background pt-[var(--stack-inset-top,0px)] pb-[var(--stack-inset-bottom,0px)]"
    >
      <Lost mood="failed" title="Veynode stopped working">
        <LostButton onClick={reset}>Try again</LostButton>
      </Lost>
    </LonePage>
  )
}
