import { useMutation, useMutationState } from "@tanstack/react-query"
import type { FileContent } from "@veynode/protocol"
import { Button, Picker, Spinner, useIsMobile } from "@veynode/ui"
import { AppWindowIcon } from "lucide-react"

import { usePlace } from "../../../data/node"
import { nodeMutation } from "../../../data/queries"
import { useAppNavigator } from "../../../navigation"
import { SessionAppIcon } from "../../../shell/AppIcon"
import { type AppOffer, appsForFile } from "../offered-apps"
import { useBringTab } from "../use-tabs"
import { savedAs } from "./saved-as"

type OpenWithProps = {
  sessionId: string
  path: string
  file: FileContent
  /** With its words, also on a phone: the file cannot be shown here. */
  isMain?: boolean
}

/** Opens a file in an App of that computer that says it shows this kind. Nothing where there is none. */
export function OpenWith({ sessionId, path, file, isMain = false }: OpenWithProps) {
  const { node, view } = usePlace(sessionId)
  const navigator = useAppNavigator()
  const bring = useBringTab(sessionId)
  const mutationKey = ["file-open", sessionId, path]
  // Its program may have to start first. Also after the person was in another tab.
  const isOpening = useMutationState({ filters: { mutationKey, status: "pending" } }).length > 0
  const { mutate } = useMutation({
    ...nodeMutation("bench/open", node),
    mutationKey,
    onMutate: () => {
      const front = () => new URLSearchParams(navigator.getState().search).get("tab")
      const [from, go] = [front(), bring()]
      // Who has gone on to another tab stays there.
      return (tab: string) => front() === from && go(tab)
    },
    onSuccess: (tab, _params, go) => go(tab),
  })
  const phone = useIsMobile()
  const bytes = savedAs(file)?.bytes
  const apps = bytes === undefined ? [] : appsForFile(view.servers, path, bytes)
  const [first] = apps
  if (!first) return null
  const openIn = ({ kind, server, tool }: AppOffer) => mutate({ sessionId, kind, server, tool, file: path })
  const icon = ({ server }: AppOffer) => <SessionAppIcon sessionId={sessionId} server={server} size={16} />
  const hasWords = isMain || !phone
  const look = {
    variant: isMain ? "outline" : "ghost",
    size: hasWords ? "sm" : "icon-sm",
    disabled: isOpening,
  } as const
  if (apps.length === 1) {
    const label = `Open in ${first.title}`
    return (
      <Button
        {...look}
        className={isMain ? "max-w-72" : "max-w-40"}
        aria-label={label}
        title={label}
        onClick={() => openIn(first)}
      >
        {isOpening ? <Spinner /> : icon(first)}
        {hasWords && <span className="truncate">{isMain ? label : first.title}</span>}
      </Button>
    )
  }
  // Two servers may call theirs the same: then what the person calls the servers.
  const nameOf = ({ title, server }: AppOffer) =>
    apps.filter((one) => one.title === title).length > 1 ? server : title
  const idOf = ({ server, tool }: AppOffer) => JSON.stringify([server, tool])
  return (
    <Picker
      title="Open with"
      align="end"
      className="w-56"
      button={<Button {...look} aria-label="Open with" title="Open with" />}
      choices={apps.map((app) => ({ id: idOf(app), name: nameOf(app), icon: icon(app) }))}
      value={undefined}
      onChoose={(id) => {
        const app = apps.find((one) => idOf(one) === id)
        if (app) openIn(app)
      }}
    >
      {isOpening ? <Spinner /> : <AppWindowIcon />}
      {hasWords && "Open with"}
    </Picker>
  )
}
