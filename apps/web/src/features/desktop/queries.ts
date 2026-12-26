import { queryOptions } from "@tanstack/react-query"
import type { DesktopWindow } from "@veynode/protocol"

import { listAudioDevices } from "../../shell/sound/player"

/** The windows beside this chat, as they are when somebody looks: they come and go. */
export const windowsQuery = (chat: string, ask: () => Promise<DesktopWindow[]>) =>
  queryOptions({ queryKey: ["desktop-windows", chat], queryFn: ask, gcTime: 0 })

/** The text in the clipboard of the desktop that is open, as it is when somebody looks. */
export const clipboardQuery = ({ name, clipboard }: { name: string; clipboard: () => Promise<string> }) =>
  queryOptions({ queryKey: ["desktop-clipboard", name], queryFn: () => clipboard(), gcTime: 0, retry: false })

/** Of this computer, so no connection is needed. */
export const audioDevicesQuery = queryOptions({
  queryKey: ["audio-devices"],
  queryFn: listAudioDevices,
  networkMode: "always",
  gcTime: 0,
})
