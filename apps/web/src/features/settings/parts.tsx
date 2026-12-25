import { Sticker, type StickerColor, type StickerKind } from "@veynode/ui"
import type { ComponentType } from "react"

import { useNode } from "../../data/node"
import { isHeld } from "../../data/nodes"
import type { SettingsPart } from "../../navigation"
import { NotConnected } from "../../shell/NotConnected"
import { AccountView } from "./AccountView"
import { AgentList, OpenStore } from "./AgentList"
import { Appearance } from "./Appearance"
import { ComputerList, OpenAddComputer } from "./ComputerList"
import { ComputerUse } from "./ComputerUse"
import { Notifications } from "./Notifications"
import { OpenApps, ServerList } from "./ServerList"
import { WebBrowser } from "./WebBrowser"

type Part = {
  title: string
  sticker: [StickerKind, StickerColor?]
  View: ComponentType
  /** One button beside the title. */
  Action?: ComponentType
  /** It is this browser's. Without a word it is the computer's, and without its node there is nothing to show. */
  of?: "browser"
}

/** What Settings has, in this order. */
export const parts: Record<SettingsPart, Part> = {
  appearance: { title: "Appearance", sticker: ["daylight"], View: Appearance, of: "browser" },
  notifications: { title: "Notifications", sticker: ["bell"], View: Notifications, of: "browser" },
  account: { title: "Account", sticker: ["person"], View: AccountView },
  computers: { title: "Computers", sticker: ["laptop", "steel"], View: ComputerList, Action: OpenAddComputer },
  agents: { title: "Agents", sticker: ["robot"], View: AgentList, Action: OpenStore },
  "computer-use": { title: "Computer use", sticker: ["pointer"], View: ComputerUse },
  web: { title: "Browser", sticker: ["globe", "lagoon"], View: WebBrowser },
  servers: { title: "MCP servers", sticker: ["plug", "sand"], View: ServerList, Action: OpenApps },
}
export const partNames = Object.keys(parts) as SettingsPart[]

export function PartIcon({ part, size }: { part: SettingsPart; size: number | "row" }) {
  const [kind, color] = parts[part].sticker
  return <Sticker kind={kind} color={color} size={size} />
}

function useThere({ of }: Part): boolean {
  const own = useNode()
  return of === "browser" || isHeld(own)
}

export function PartView({ part }: { part: SettingsPart }) {
  const { View } = parts[part]
  return useThere(parts[part]) ? <View /> : <NotConnected />
}

export function PartAction({ part }: { part: SettingsPart }) {
  const { Action } = parts[part]
  return useThere(parts[part]) && Action ? <Action /> : null
}
