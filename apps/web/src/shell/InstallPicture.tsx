import {
  ArrowLeftIcon,
  BookmarkIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  EllipsisVerticalIcon,
  GlassesIcon,
  LanguagesIcon,
  type LucideIcon,
  MonitorDownIcon,
  RotateCwIcon,
  SearchIcon,
  ShareIcon,
  SquarePlusIcon,
  StarIcon,
  TextAlignStartIcon,
} from "lucide-react"
import type { ReactNode } from "react"

import { pageHost } from "../data/hosted"
import { Logo } from "./Logo"

/** What to press. */
const HERE = "outline-2 outline-offset-2 outline-primary"
const CARD = "bg-background shadow-sm dark:bg-white/10"

const Bar = ({ children }: { children: ReactNode }) => (
  <div className="flex w-full items-center gap-2 px-4 text-sm">{children}</div>
)
const Round = ({ icon: Icon }: { icon: LucideIcon }) => (
  <span className={`grid size-10 flex-none place-items-center rounded-full ${CARD}`}>
    <Icon className="size-4.5" />
  </span>
)
const Address = ({ children }: { children?: ReactNode }) => (
  <span className={`flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full px-3 ${CARD}`}>
    {children ?? <span className="flex-1 truncate">{pageHost()}</span>}
  </span>
)

type Line = [icon: LucideIcon | undefined, name: string]
/** A piece of a menu: one line of it is the one. */
const Menu = ({ lines, here }: { lines: Line[]; here: string }) => (
  <div className={`w-60 rounded-2xl p-1.5 text-sm ${CARD}`}>
    {lines.map(([Icon, name]) => (
      <div
        key={name}
        className={`flex h-8 items-center gap-2.5 rounded-lg px-2.5 ${name === here ? "font-medium outline-2 -outline-offset-2 outline-primary" : "text-muted-foreground"}`}
      >
        {Icon && <Icon className="size-4 flex-none" />}
        <span className="truncate">{name}</span>
      </div>
    ))}
  </div>
)

const Action = ({ icon: Icon, name, isHere = false }: { icon: LucideIcon; name: string; isHere?: boolean }) => (
  <span className="flex w-18 flex-col items-center gap-1 text-center text-[11px] leading-tight">
    <span className={`grid size-11 place-items-center rounded-full ${CARD} ${isHere ? HERE : ""}`}>
      <Icon className="size-5" />
    </span>
    {name}
  </span>
)

/** The form or the question at the end: what is installed, and the button. */
const Ask = ({ title, button, more }: { title: string; button: string; more?: ReactNode }) => (
  <div className={`flex w-64 flex-col gap-3 rounded-2xl p-3.5 text-sm ${CARD}`}>
    <div className="flex items-center justify-between gap-2">
      <span className="font-medium">{title}</span>
      <span className={`rounded-full bg-primary px-3 py-1 font-medium text-primary-foreground ${HERE}`}>{button}</span>
    </div>
    <div className="flex items-center gap-2.5">
      <Logo size={32} />
      Veynode
    </div>
    {more}
  </div>
)

const Icons = ({ children }: { children: ReactNode }) => (
  <div className="flex items-end gap-4">
    <span className="mb-5 size-12 rounded-xl bg-foreground/10" />
    <span className="flex flex-col items-center gap-1 text-xs">
      <span className={`rounded-xl ${HERE}`}>{children}</span>
      Veynode
    </span>
    <span className="mb-5 size-12 rounded-xl bg-foreground/10" />
  </div>
)

const Switch = ({ isOn }: { isOn: boolean }) => (
  <span
    className={`flex h-5 w-9 flex-none rounded-full p-0.5 ${isOn ? "justify-end bg-[#34c759]" : "bg-foreground/20"}`}
  >
    <span className="size-4 rounded-full bg-white" />
  </span>
)

/** A piece of the iPhone's Settings: rows that open a page, or with a switch, and one of them is the one. */
const SettingsRows = ({ rows, here }: { rows: [name: string, isOn?: boolean][]; here: string }) => (
  <div className={`w-72 max-w-[calc(100%-2rem)] rounded-2xl p-1.5 text-sm ${CARD}`}>
    {rows.map(([name, isOn]) => (
      <div
        key={name}
        className={`flex min-h-10 items-center justify-between gap-3 rounded-xl px-2.5 py-1 ${name === here ? "font-medium outline-2 -outline-offset-2 outline-primary" : "text-muted-foreground"}`}
      >
        {name}
        {isOn === undefined ? <ChevronRightIcon className="size-4 flex-none opacity-50" /> : <Switch isOn={isOn} />}
      </div>
    ))}
  </div>
)

const PICTURES = {
  "ios-menu": () => (
    <Bar>
      <Round icon={ArrowLeftIcon} />
      <Address>
        <span className={`rounded-md p-0.5 ${HERE}`}>
          <TextAlignStartIcon className="size-4.5" />
        </span>
        <span className="flex-1 truncate text-center">{pageHost()}</span>
        <RotateCwIcon className="size-4" />
      </Address>
      <Round icon={CopyIcon} />
    </Bar>
  ),
  "ios-share": () => (
    <Menu
      here="Share"
      lines={[
        [LanguagesIcon, "Translate"],
        [ShareIcon, "Share"],
        [BookmarkIcon, "Add to Bookmarks"],
      ]}
    />
  ),
  "ios-more": () => (
    <div className="flex gap-2">
      <Action icon={CopyIcon} name="Copy" />
      <Action icon={BookmarkIcon} name="Add to Bookmarks" />
      <Action icon={GlassesIcon} name="Add to Reading List" />
      <Action icon={ChevronDownIcon} name="View More" isHere />
    </div>
  ),
  "ios-add": () => (
    <Menu
      here="Add to Home Screen"
      lines={[
        [StarIcon, "Add to Favorites"],
        [SearchIcon, "Find on Page"],
        [SquarePlusIcon, "Add to Home Screen"],
      ]}
    />
  ),
  "ios-form": () => (
    <Ask
      title="Add to Home Screen"
      button="Add"
      more={
        <div className="flex items-center justify-between border-t pt-2.5">
          Open as Web App
          <Switch isOn />
        </div>
      }
    />
  ),
  icon: () => (
    <Icons>
      <Logo size={48} />
    </Icons>
  ),
  "settings-apps": () => <SettingsRows here="Apps" rows={[["Privacy & Security"], ["Apps"]]} />,
  "settings-safari": () => <SettingsRows here="Safari" rows={[["Reminders"], ["Safari"], ["Shortcuts"]]} />,
  "settings-advanced": () => (
    <SettingsRows here="Advanced" rows={[["Automatically Save Offline", false], ["Advanced"]]} />
  ),
  "settings-flags": () => <SettingsRows here="Feature Flags" rows={[["JavaScript", true], ["Feature Flags"]]} />,
  "settings-60fps": () => (
    <SettingsRows
      here="Prefer Page Rendering Updates near 60fps"
      rows={[
        ["Permissions API", true],
        ["Prefer Page Rendering Updates near 60fps", false],
        ["Private Click Measurement Debug Mode", false],
      ]}
    />
  ),
  "mac-file": () => (
    <div className="flex flex-col items-start gap-1.5">
      <span className="flex gap-3 px-2 text-sm">
        <b>Safari</b>
        <span className="rounded bg-foreground/15 px-1.5">File</span>
        <span>Edit</span>
        <span>View</span>
      </span>
      <Menu
        here="Add to Dock…"
        lines={[
          [undefined, "Save As…"],
          [undefined, "Add to Dock…"],
          [undefined, "Print…"],
        ]}
      />
    </div>
  ),
  "mac-form": () => <Ask title="Add to Dock" button="Add" />,
  "android-menu": () => (
    <Bar>
      <Address />
      <span className={`grid size-8 place-items-center rounded-full ${HERE}`}>
        <EllipsisVerticalIcon className="size-5" />
      </span>
    </Bar>
  ),
  "android-install": () => (
    <Menu
      here="Install and create shortcut"
      lines={[
        [SearchIcon, "Find in page"],
        [LanguagesIcon, "Translate…"],
        [MonitorDownIcon, "Install and create shortcut"],
      ]}
    />
  ),
  "chrome-bar": () => (
    <Bar>
      <RotateCwIcon className="size-4 flex-none" />
      <Address>
        <span className="flex-1 truncate">{pageHost()}</span>
        <span className={`rounded-md p-0.5 ${HERE}`}>
          <MonitorDownIcon className="size-4.5" />
        </span>
        <StarIcon className="size-4" />
      </Address>
      <EllipsisVerticalIcon className="size-4 flex-none" />
    </Bar>
  ),
  "chrome-ask": () => <Ask title="Install app" button="Install" />,
}
export type PictureName = keyof typeof PICTURES

/** A piece of the browser as it looks there, with what to press in a frame. The words beside it say the same. */
export function InstallPicture({ of }: { of: PictureName }) {
  const Picture = PICTURES[of]
  return (
    <div aria-hidden className="grid min-h-24 place-items-center overflow-hidden rounded-2xl bg-muted py-4 select-none">
      <Picture />
    </div>
  )
}
