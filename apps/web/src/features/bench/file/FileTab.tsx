import { useQuery } from "@tanstack/react-query"
import { inFolder } from "@veynode/protocol"
import { Spinner } from "@veynode/ui"
import { useEffect, useRef } from "react"

import { Empty } from "../../../shell/Page"
import { callsOn, editingCalls, outputText } from "../chat-edits"
import { fileQuery, useFollowed } from "../queries"
import { useAll } from "../use-all"
import { useWholeCalls } from "../whole-calls"
import { AddToContext } from "./AddToContext"
import { FileBar, type FileProps } from "./FileBar"
import { FileMedia } from "./FileMedia"
import { FilePicture } from "./FilePicture"
import { noPreview } from "./no-preview"
import { TextFile } from "./TextFile"

/** A file on the chat's computer, as it is there now: also after a command or the person has changed it. */
export function FileTab(props: FileProps) {
  const { session, path } = props
  const { data, error } = useQuery({ ...fileQuery(session.id, path), ...useFollowed() })
  if (!data) return error ? <Nothing {...props} why={error.message} /> : <Waiting {...props} />
  if (data.kind === "missing") return <Gone {...props} />
  const file = {
    ...props,
    end: (
      <>
        {/* A session that is a terminal has nobody to tell. */}
        {session.agent !== undefined && <AddToContext sessionId={session.id} path={path} />}
        {props.end}
      </>
    ),
  }
  if (data.kind === "text")
    return <TextFile {...file} text={data.text} note={data.cut && "Only the first 1 MB is shown"} />
  if (data.kind === "other") return <Nothing {...file} why={noPreview(data, path)!} />
  return (
    <>
      <FileBar {...file} />
      {data.kind === "media" ? (
        <FileMedia sessionId={session.id} path={path} file={data} />
      ) : (
        <FilePicture sessionId={session.id} path={path} file={data} />
      )}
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
  return error || (loaded && ready) ? (
    <Nothing {...file} why="This file is not there any more" />
  ) : (
    <Waiting {...file} />
  )
}

const Nothing = ({ why, ...file }: FileProps & { why: string }) => (
  <>
    <FileBar {...file} />
    <Empty title={why} />
  </>
)

/** Mostly it is here in a moment: a spinner would only flash. */
const Waiting = (file: FileProps) => (
  <>
    <FileBar {...file} />
    <div className="grid flex-1 animate-in place-items-center delay-300 fill-mode-both fade-in">
      <Spinner />
    </div>
  </>
)
