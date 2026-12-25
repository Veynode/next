import type { Session } from "@veynode/protocol"
import { Button } from "@veynode/ui"
import { ChevronLeftIcon, SquareArrowOutUpRightIcon } from "lucide-react"
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"

import { Empty } from "../../../shell/Page"
import { FileTab } from "../file/FileTab"
import { useBenchTabs } from "../use-tabs"
import { FileTree } from "./FileTree"
import { useLook } from "./look"

/** From this width on a file is shown beside the others, and else in their place. */
const WIDE = 600

/** The files of a chat's folder, and one of them. */
export function FilesTab({ session }: { session: Session }) {
  const box = useRef<HTMLDivElement>(null)
  const wide = useWide(box)
  const [{ file }, change] = useLook(session.id)
  const { open } = useBenchTabs(session.id)
  // A file in place of the others takes the focus with the row that had it: the keys are to stay in this tab.
  const last = useRef(file)
  useEffect(() => {
    const isOther = last.current !== file
    last.current = file
    if (isOther && document.activeElement === document.body) box.current?.focus({ preventScroll: true })
  }, [file])
  const path = `${session.cwd}/${file}`
  const shown = file !== undefined && (
    <FileTab
      key={file}
      session={session}
      path={path}
      start={
        !wide && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="All files"
            title="All files"
            onClick={() => change({ file: undefined })}
          >
            <ChevronLeftIcon />
          </Button>
        )
      }
      end={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Open in a tab"
          title="Open in a tab"
          onClick={() => open({ kind: "file", path })}
        >
          <SquareArrowOutUpRightIcon />
        </Button>
      }
    />
  )
  return (
    <div ref={box} tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 outline-none">
      {wide === undefined ? null : wide ? (
        <>
          <div className="flex min-w-0 flex-1 flex-col">{shown || <Empty title="Choose a file to see it here" />}</div>
          <div className="flex w-72 flex-none border-l">
            <FileTree session={session} />
          </div>
        </>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col">{shown || <FileTree session={session} />}</div>
      )}
    </div>
  )
}

/** Whether there is room for two beside each other. Undefined until it is measured, before anything is painted. */
function useWide(box: RefObject<HTMLElement | null>): boolean | undefined {
  const [wide, setWide] = useState<boolean>()
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    // Without a width it is hidden, and stays as it was.
    const read = () => element.clientWidth > 0 && setWide(element.clientWidth >= WIDE)
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [box])
  return wide
}
