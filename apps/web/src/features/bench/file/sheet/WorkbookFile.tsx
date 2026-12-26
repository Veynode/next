import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query"
import type { FileContent } from "@veynode/protocol"
import { fileSticker, Tabs, TabsList, TabsTrigger } from "@veynode/ui"
import { type ReactNode, useState } from "react"

import { bringParts } from "../../../../data/media"
import { Empty } from "../../../../shell/Page"
import { Pending } from "../../Pending"
import { SheetTable } from "./SheetTable"
import { openWorkbook } from "./xlsx"

type OtherFile = Extract<FileContent, { kind: "other" }>

/** They are large, and quickly read again. */
const kept = { staleTime: Number.POSITIVE_INFINITY, gcTime: 60_000, structuralSharing: false, retry: false }

const workbookQuery = (sessionId: string, path: string, { version, bytes = 0, mimeType = "" }: OtherFile) =>
  queryOptions({
    queryKey: ["workbook", sessionId, path, version],
    queryFn: async ({ client, signal }) => {
      const file = await bringParts(client, sessionId, path, { version, bytes, mimeType }, signal)
      return openWorkbook(new Uint8Array(await file.arrayBuffer()))
    },
    ...kept,
  })

type WorkbookFileProps = {
  sessionId: string
  path: string
  file: OtherFile
  /** What is there when it cannot be read. */
  instead: (why: string) => ReactNode
}

/** A spreadsheet to look at: its sheets, one at a time. */
export default function WorkbookFile({ sessionId, path, file, instead }: WorkbookFileProps) {
  // While the agent writes it anew, what was there stays until the new one is here.
  const book = useQuery({ ...workbookQuery(sessionId, path, file), placeholderData: keepPreviousData })
  const [chosen, setChosen] = useState<string>()
  const sheets = book.data?.sheets ?? []
  const shown = sheets.find(({ name }) => name === chosen) ?? sheets[0]
  const sheet = useQuery({
    queryKey: ["sheet", sessionId, path, book.isPlaceholderData ? "before" : file.version, shown?.name],
    queryFn: () => shown!.read(),
    enabled: shown !== undefined && !book.isPlaceholderData,
    placeholderData: (before, query) => (query?.queryKey[4] === shown?.name ? before : undefined),
    ...kept,
  })
  const error = book.error ?? sheet.error
  if (error && !sheet.data) return instead(error.message)
  if (!shown) return <Pending sessionId={sessionId} />
  return (
    <>
      {sheets.length > 1 && (
        <Tabs value={shown.name} onValueChange={setChosen} className="flex-none overflow-x-auto px-4 pb-2">
          <TabsList>
            {sheets.map(({ name }) => (
              <TabsTrigger key={name} value={name} className="px-3">
                {name}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      {!sheet.data ? (
        <Pending sessionId={sessionId} />
      ) : sheet.data.rows.length === 0 ? (
        <Empty title="This sheet is empty" sticker={fileSticker(path)} />
      ) : (
        <SheetTable key={shown.name} sheet={sheet.data} />
      )}
    </>
  )
}
