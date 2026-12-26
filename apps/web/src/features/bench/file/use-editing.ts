import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { FileContent } from "@veynode/protocol"
import { merged, toast } from "@veynode/ui"
import { useEffect, useState } from "react"

import { afterSave, asWritten, beside, drafted, type FileDraft, fileDrafts } from "../../../data/file-drafts"
import { nodes } from "../../../data/node"
import { nodeMutation } from "../../../data/queries"
import { fileQuery } from "../queries"
import { asRead, asText } from "./svg"

/** What somebody else did to the file since the person began to write. `other`: nothing can be written in it any more. */
export type Since = "changed" | "gone" | "other"

export type Editing = {
  draft: FileDraft | undefined
  /** What is in the file now, as far as it is known. */
  file: FileContent | undefined
  since: Since | undefined
  isSaving: boolean
  /** The two are to be seen beside each other. */
  compares: boolean
  setCompares: (compares: boolean) => void
  write: (text: string) => void
  /** Asks first where somebody else has changed the file. */
  save: () => void
  /** Puts it in the place of what is in the file now, which the person has seen. */
  saveOver: () => void
  discard: () => void
  /** The person's text with what somebody else has changed in other places. Undefined where both changed the same. */
  both: (() => void) | undefined
}

const sinceOf = (draft: FileDraft, file: FileContent | undefined): Since | undefined => {
  if (!file || file.version === draft.version) return undefined
  if (file.kind === "missing") return "gone"
  return file.kind === "text" && file.edit ? "changed" : "other"
}

/**
 * Writing in a file, and saving it. Undefined for one that is only to be looked at. Nothing goes into the file but what
 * the person saves, and nothing somebody else has written goes from it without them having seen that. `file`: as `asText`.
 */
export function useEditing(
  sessionId: string,
  path: string,
  file: FileContent | undefined,
  draft: FileDraft | undefined,
): Editing | undefined {
  const client = useQueryClient()
  const { queryKey } = fileQuery(sessionId, path)
  const [compares, setCompares] = useState(false)
  const change = (next: FileDraft | undefined) => fileDrafts.set(sessionId, path, next)
  const now = () => fileDrafts.of(sessionId, path)
  // It was saved, and the answer was lost, or it is another version with the same in it.
  useEffect(() => {
    if (draft && file) fileDrafts.set(sessionId, path, beside(draft, file))
  }, [sessionId, path, draft, file])
  /** What was asked for last knows an older version, and would bring that back. */
  const setFile = async (is: FileContent) => {
    await client.cancelQueries({ queryKey, exact: true })
    client.setQueryData(queryKey, is)
  }
  const saving = useMutation({
    ...nodeMutation("file/write", nodes.of(sessionId).node),
    onSuccess: async (answer, { text, version }) => {
      if (answer.kind === "saved") {
        const { version, bytes } = answer
        await setFile(asRead(path, { kind: "text", version, text, cut: false, bytes, edit: true }))
        change(afterSave(now(), text, version))
        setCompares(false)
        return
      }
      await setFile(answer.now)
      const mine = now()
      const there = asText(answer.now)
      const left = mine && beside(mine, there)
      change(left)
      if (!left) return
      if (left.version !== there.version) setCompares(sinceOf(left, there) === "changed")
      // Only its version was another one. Once: it is not to go on by itself for ever.
      else if (left.version !== version) saving.mutate({ sessionId, path, text: left.text, version: left.version })
    },
  })
  const isText = file?.kind === "text" && file.edit === true
  if (!draft && !isText) return undefined

  const since = draft && sinceOf(draft, file)
  const put = (version: string) => {
    if (draft && !saving.isPending) saving.mutate({ sessionId, path, text: draft.text, version })
  }
  const together =
    compares && draft && since === "changed" && file?.kind === "text"
      ? merged(draft.was, draft.text, asWritten(file.text))
      : undefined
  return {
    draft,
    file,
    since,
    isSaving: saving.isPending,
    compares: compares && draft !== undefined && since !== "gone" && since !== "other",
    setCompares,
    write: (text) => {
      const base = now() ?? (isText ? { version: file.version, was: asWritten(file.text) } : undefined)
      if (base) change(drafted(base, text))
    },
    save: () => {
      if (!draft || since === "other") return
      if (since === "changed") setCompares(true)
      else put(since === "gone" ? file!.version : draft.version)
    },
    saveOver: () => file && put(file.version),
    discard: () => {
      if (!draft) return
      change(undefined)
      setCompares(false)
      toast.undo(
        "Changes discarded",
        // Unless something else was written since.
        () => now() ?? change(draft),
        () => {},
        { sticker: "doc" },
      )
    },
    both:
      together === undefined
        ? undefined
        : () => {
            if (file?.kind === "text") change(drafted({ version: file.version, was: asWritten(file.text) }, together))
            setCompares(false)
          },
  }
}
