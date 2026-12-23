import { Button, Selectable, Spinner } from "@veynode/ui"
import { ArrowLeftIcon } from "lucide-react"
import { type ReactNode, useEffect, useEffectEvent, useState } from "react"

import type { GitCommitDetail } from "../git"
import { Counts } from "./Bar"
import { ChangedFile } from "./ChangedFile"
import { type Deed, MoreMenu } from "./MoreMenu"
import { areSmall } from "./open-files"
import { readSelection } from "./selection"
import { ask, type Given } from "./store"

/** All there is to say of a commit, or of a stash. Undefined until it is here. */
export function useDetail(commit: string, stash = false): GitCommitDetail | Error | undefined {
  const [detail, setDetail] = useState<GitCommitDetail | Error>()
  useEffect(() => {
    let here = true
    const keep = (is: GitCommitDetail | Error) => here && setDetail(is)
    ask<GitCommitDetail>("show", { commit, stash }).then(keep, keep)
    return () => {
      here = false
    }
  }, [commit, stash])
  return detail
}

type OpenedProps = {
  /** What it is, in a word. */
  name: ReactNode
  /** What its menu is about, and what it says. */
  title: string
  label: string | undefined
  back: string
  side: `commit:${string}` | `stash:${string}`
  detail: GitCommitDetail | Error | undefined
  deeds: Deed[]
  busy: boolean
  /** The file it was opened for. It is the one that is open. */
  path?: string | undefined
  onAdd: ((files: Given[]) => void) | undefined
  onClose: () => void
  /** Over the files. */
  children: ReactNode
}

/** A commit or a stash over the list it is in: what it says, and what it changed. */
export function Opened(props: OpenedProps) {
  const { name, title, label, back, side, detail, deeds, busy, path, onAdd, onClose, children } = props
  const close = useEffectEvent(onClose)
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      // An open menu or dialog closes first.
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("[role=menu], [role=dialog]"))
        return
      close()
    }
    addEventListener("keydown", press)
    return () => removeEventListener("keydown", press)
  }, [])

  const changes = detail instanceof Error ? undefined : detail?.changes
  return (
    <section className="absolute inset-0 z-10 flex flex-col bg-background" aria-label={label}>
      <div className="flex flex-none items-center gap-2 px-3 py-2 text-sm">
        <Button variant="ghost" size="icon-sm" aria-label={back} onClick={onClose}>
          <ArrowLeftIcon />
        </Button>
        {name}
        {changes && <Counts {...changes} />}
        {deeds.length > 0 && <MoreMenu title={title} busy={busy} deeds={deeds} />}
      </div>
      <Selectable
        className="flex flex-col gap-2 overscroll-contain px-3 pb-[calc(12px+var(--inset-bottom))] *:flex-none"
        inset="var(--inset-bottom)"
        read={readSelection}
        onAdd={onAdd}
      >
        {children}
        {detail === undefined && <Spinner className="mx-auto my-8" />}
        {detail instanceof Error && <p className="px-3 text-sm text-muted-foreground">{detail.message}</p>}
        {changes?.files.map((file) => (
          <ChangedFile
            key={file.path}
            scope={side}
            file={file}
            defaultOpen={path === undefined ? areSmall(changes) : file.path === path}
          />
        ))}
        {changes && changes.total > changes.files.length && (
          <p className="py-2 text-center text-sm text-muted-foreground">
            And {changes.total - changes.files.length} more files
          </p>
        )}
        {changes?.total === 0 && <p className="px-3 text-sm text-muted-foreground">It changed no files</p>}
      </Selectable>
    </section>
  )
}
