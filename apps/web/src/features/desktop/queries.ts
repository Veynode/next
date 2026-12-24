import { queryOptions } from "@tanstack/react-query"
import type { DesktopWindow } from "@veynode/protocol"

import type { Place } from "../../data/nodes"
import { listAudioDevices } from "../../shell/sound/player"

/** What the system on that computer still wants before its screen can be shown. */
export const permissionsQuery = ({ id, node }: Place) =>
  queryOptions({
    queryKey: ["computer-use", id],
    queryFn: () => node.request("computer_use/status", {}),
  })

/** The windows beside this chat, as they are when somebody looks: they come and go. */
export const windowsQuery = (chat: string, ask: () => Promise<DesktopWindow[]>) =>
  queryOptions({ queryKey: ["desktop-windows", chat], queryFn: ask, gcTime: 0 })

/** Of this computer, so no connection is needed. */
export const audioDevicesQuery = queryOptions({
  queryKey: ["audio-devices"],
  queryFn: listAudioDevices,
  networkMode: "always",
  gcTime: 0,
})
