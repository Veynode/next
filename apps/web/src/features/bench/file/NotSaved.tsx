import { useFileDraft } from "../../../data/file-drafts"

/** The dot of a file with changes that are not saved. */
export function NotSaved({ sessionId, path }: { sessionId: string; path: string }) {
  const { draft } = useFileDraft(sessionId, path)
  return draft && <span role="img" aria-label="Not saved" className="mr-1 size-2 flex-none rounded-full bg-primary" />
}
