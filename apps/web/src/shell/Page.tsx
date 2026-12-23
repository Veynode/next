import type { ReactNode } from "react"
import { LonePage, PageScroll, useMode, usePage } from "@veynode/navigation/react"
import { ChevronLeft } from "lucide-react"
import { Button } from "@veynode/ui"

import { Lost, LostButton } from "./Lost"

type PageProps = {
  children: ReactNode
  /** The content says itself what the page is. */
  untitled?: boolean
  /** What can be done with the page: one button, at the end of its title. */
  action?: ReactNode
}

/**
 * A page: its content, which scrolls below its title bar. That does not stick to the top of what scrolls: Safari fills
 * the status bar with the colour of what does, and leaves it so when a dialog or a picture covers the page.
 */
export function Page({ children, untitled = false, action }: PageProps) {
  const { entry, backTo, goBack } = usePage()
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-background">
      <TitleBar title={untitled ? undefined : entry.title} onBack={backTo && goBack}>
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
  /** After the title, quieter. While the title is changed it makes room. */
  detail?: ReactNode
  onBack: (() => void) | undefined
  /** The page has no column: what is in it goes from edge to edge. */
  wide?: boolean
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

/** One line over the page's column, with the way back on a phone. A rule parts it from what scrolls below it. */
export function TitleBar({
  title,
  icon,
  detail,
  onBack,
  wide = false,
  over = false,
  onTitle,
  field,
  children,
}: TitleBarProps) {
  const phone = useMode() === "stack"
  return (
    <header
      data-over-talk={over ? "" : undefined}
      // Beside the keyboard on a phone on its side there is room for the words, and for nothing else.
      className={`flex-none px-4 pt-[var(--stack-inset-top,0px)] in-data-stack-tight:not-focus-within:hidden ${over ? "" : "bg-background"} ${over || title === undefined ? "" : "border-b"}`}
    >
      <div className={`mx-auto flex h-14 w-full ${wide ? "" : "max-w-3xl"} items-center gap-2`}>
        {phone && onBack && (
          // Its arrow stands at the column's edge.
          <div className="-ml-2 flex flex-none">
            <BackButton onClick={onBack} />
          </div>
        )}
        {title !== undefined && (
          // Over cards, in line with their words. With an icon it is a talk's, whose words are at the column's edge.
          <div className={`flex min-w-0 items-center gap-2 ${icon ? "" : "md:pl-3"}`}>
            {icon}
            <h1 className={`min-w-0 text-sm font-semibold max-md:text-base ${onTitle ? "" : "truncate"}`}>
              {field ? (
                field
              ) : onTitle ? (
                // Its shade is wider than the words, which stay where they are.
                <button
                  type="button"
                  title="Rename"
                  className="-mx-1 block max-w-[calc(100%+8px)] cursor-pointer truncate rounded-sm px-1 py-1 outline-none hover:bg-muted max-md:py-2.5"
                  onClick={onTitle}
                >
                  {title}
                </button>
              ) : (
                title
              )}
            </h1>
            {detail && !field && (
              <div className="max-w-60 flex-none truncate text-sm text-muted-foreground max-md:max-w-24">{detail}</div>
            )}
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

/** Nothing here: one line, and what there is to do about it, in the middle of what can be seen. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center text-sm text-muted-foreground">
      <p>{title}</p>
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
