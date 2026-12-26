import { useQuery } from "@tanstack/react-query"
import { inFolder } from "@veynode/protocol"
import { fileSticker } from "@veynode/ui"
import { lazy, Suspense, useEffect, useRef } from "react"

import { Empty } from "../../../shell/Page"
import { callsOn, editingCalls, outputText } from "../chat-edits"
import { Pending } from "../Pending"
import { fileQuery, useFollowed } from "../queries"
import { useAll } from "../use-all"
import { useWholeCalls } from "../whole-calls"
import { AddToContext } from "./AddToContext"
import { FileBar, type FileProps } from "./FileBar"
import { FileMedia } from "./FileMedia"
import { FilePicture } from "./FilePicture"
import { OpenWith } from "./OpenWith"
import { mediaIn, noPreview, showsWorkbook } from "./no-preview"
import { SaveFile } from "./SaveFile"
import { tooLarge } from "./saved-as"
import { TextFile } from "./TextFile"

/** What reads a spreadsheet only loads with the first one. */
const WorkbookFile = lazy(() => import("./sheet/WorkbookFile"))

/** A file on the chat's computer, as it is there now: also after a command or the person has changed it. */
export function FileTab(props: FileProps) {
  const { session, path } = props
  const { data, error } = useQuery({ ...fileQuery(session.id, path), ...useFollowed() })
  if (!data) return <Nothing {...props} error={error} />
  if (data.kind === "missing") return <Gone {...props} />
  const isWorkbook = showsWorkbook(data, path)
  const media = mediaIn(data, path)
  const isShown = data.kind !== "other" || isWorkbook || media !== undefined
  const saving = { sessionId: session.id, path, file: data }
  const limit = tooLarge(data)
  const file = {
    ...props,
    end: (
      <>
        {isShown && <OpenWith {...saving} />}
        {isShown && <SaveFile {...saving} />}
        {/* A session that is a terminal has nobody to tell. */}
        {session.agent !== undefined && <AddToContext sessionId={session.id} path={path} />}
        {props.end}
      </>
    ),
  }
  if (data.kind === "text")
    return (
      <TextFile
        {...file}
        text={data.text}
        note={data.cut && ["Only the first 1 MB is shown", limit].filter(Boolean).join(". ")}
      />
    )
  const instead = (why: string | undefined) => (
    <Empty title={why ?? limit ?? ""} detail={why ? limit : undefined} sticker={fileSticker(path)}>
      <div className="flex max-w-full flex-wrap justify-center gap-2">
        <OpenWith {...saving} isMain />
        <SaveFile {...saving} isMain />
      </div>
    </Empty>
  )
  if (media)
    return (
      <>
        <FileBar {...file} />
        <FileMedia sessionId={session.id} path={path} file={media} />
      </>
    )
  if (data.kind === "other")
    return (
      <>
        <FileBar {...file} />
        {isWorkbook ? (
          <Suspense fallback={<Pending sessionId={session.id} />}>
            <WorkbookFile sessionId={session.id} path={path} file={data} instead={instead} />
          </Suspense>
        ) : (
          instead(noPreview(data, path))
        )}
      </>
    )
  return (
    <>
      <FileBar {...file} />
      {data.kind === "picture" && <FilePicture sessionId={session.id} path={path} file={data} />}
    </>
  )
}

/** It is not on the disk any more. What the agent wrote in it is still in the chat. */
function Gone(file: FileProps) {
  const { id, cwd } = file.session
  const { all, ready: loaded } = useAll(id, "edits")
  const name = inFolder(file.path, cwd)
  const { calls, ready, error } = useWholeCalls(id, callsOn(editingCalls(all), cwd, name))
  /** After a time without a connection it may take a moment until all of the chat is here again. */
  const last = useRef<string>(undefined)
  const text = loaded && ready ? outputText(calls, cwd, name) : last.current
  useEffect(() => {
    last.current = text
  }, [text])
  if (text) return <TextFile {...file} text={text} note="This file is gone. This is how the agent left it." />
  return <Nothing {...file} why={error || (loaded && ready) ? "This file is not there any more" : undefined} />
}

/** Without a reason it is on its way. */
const Nothing = ({ why, error, ...file }: FileProps & { why?: string | undefined; error?: Error | null }) => (
  <>
    <FileBar {...file} />
    {why === undefined ? (
      <Pending sessionId={file.session.id} error={error} />
    ) : (
      <Empty title={why} sticker={fileSticker(file.path)} state="failed" />
    )}
  </>
)
