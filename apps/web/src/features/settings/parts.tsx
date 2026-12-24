import {
  BellIcon,
  BotIcon,
  GlobeIcon,
  LayoutGridIcon,
  LaptopIcon,
  type LucideIcon,
  MousePointerClickIcon,
  PlugIcon,
  SunMoonIcon,
  UserIcon,
} from "lucide-react"
import type { ComponentType } from "react"

import { useNode } from "../../data/node"
import type { SettingsPart } from "../../navigation"
import { NotConnected } from "../../shell/NotConnected"
import { AccountView } from "./AccountView"
import { AgentList, OpenStore } from "./AgentList"
import { Appearance } from "./Appearance"
import { AppList } from "./AppList"
import { ComputerList, OpenAddComputer } from "./ComputerList"
import { ComputerUse } from "./ComputerUse"
import { Notifications } from "./Notifications"
import { AddServer, ServerList } from "./ServerList"
import { WebBrowser } from "./WebBrowser"

type Part = {
  title: string
  icon: LucideIcon
  View: ComponentType
  /** One button beside the title. */
  Action?: ComponentType
  /** It is this browser's. Without a word it is the computer's, and without its node there is nothing to show. */
  of?: "browser"
}

/** What Settings has, in this order. */
export const parts: Record<SettingsPart, Part> = {
  appearance: { title: "Appearance", icon: SunMoonIcon, View: Appearance, of: "browser" },
  notifications: { title: "Notifications", icon: BellIcon, View: Notifications, of: "browser" },
  account: { title: "Account", icon: UserIcon, View: AccountView },
  computers: { title: "Computers", icon: LaptopIcon, View: ComputerList, Action: OpenAddComputer },
  agents: { title: "Agents", icon: BotIcon, View: AgentList, Action: OpenStore },
  "computer-use": { title: "Computer use", icon: MousePointerClickIcon, View: ComputerUse },
  web: { title: "Browser", icon: GlobeIcon, View: WebBrowser },
  apps: { title: "MCP Apps", icon: LayoutGridIcon, View: AppList },
  servers: { title: "MCP servers", icon: PlugIcon, View: ServerList, Action: AddServer },
}
export const partNames = Object.keys(parts) as SettingsPart[]

function useThere({ of }: Part): boolean {
  const { status } = useNode()
  return of === "browser" || status === "online"
}

export function PartView({ part }: { part: SettingsPart }) {
  const { View } = parts[part]
  return useThere(parts[part]) ? <View /> : <NotConnected />
}

export function PartAction({ part }: { part: SettingsPart }) {
  const { Action } = parts[part]
  return useThere(parts[part]) && Action ? <Action /> : null
}
