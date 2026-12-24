import type { ContextReport, QuotaLimit, SessionConfigOption, SessionState } from "@veynode/protocol"
import {
  Context,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSub,
  DropdownMenuSubContent,
  Skeleton,
  useIsMobile,
} from "@veynode/ui"
import { ChevronDownIcon, SlidersHorizontalIcon } from "lucide-react"
import type { ReactNode } from "react"

import {
  modeNameOf,
  modeTitleOf,
  nameOf,
  type OnConfigure,
  type Select,
  Setting,
  settingOf,
  SettingTrigger,
  SubTrigger,
  type Switch,
  SwitchItem,
} from "./choices"
import { ModelMenu } from "./ModelMenu"
import { pagesOf, SettingSheet, SeveralRows } from "./SettingSheet"
import { limitInWords } from "./usage"

export type ConfigBarProps = {
  state: SessionState
  onConfigure: OnConfigure
  /** What fills the context, null when the agent does not say. `onOpen`: the person wants to see it. */
  context: {
    details: ContextReport | null | undefined
    failed?: boolean
    /** What is left of the agent's account, null when it does not say. */
    limits?: QuotaLimit[] | null | undefined
    onOpen?: () => void
  }
  end?: ReactNode
}

/**
 * Under the composer: the agent's settings, as the agent offers them, and how full its context is. On a phone the mode
 * is behind the + (`AddMenu`), and the buttons are only words, without arrows, or they would not fit.
 */
export function ConfigBar({ state, onConfigure, context: { limits, ...context }, end }: ConfigBarProps) {
  const phone = useIsMobile()
  const { config, usage, starting } = state
  const mode = settingOf(config, "mode")
  const model = settingOf(config, "model")
  // Both belong to the model: without one they are settings like the others.
  const effort = model && settingOf(config, "thought_level")
  const switches = config.filter(
    (option): option is Switch =>
      model !== undefined && option.type === "boolean" && option.category === "model_config",
  )
  const placed = new Set<SessionConfigOption | undefined>([mode, model, effort, ...switches])
  const rest = config.filter((option) => !placed.has(option))
  return (
    <div data-slot="config-bar" aria-busy={starting}>
      {/* Where the buttons will be, until the agent says what it can be set to. */}
      {starting && config.length === 0 && (
        <>
          {!phone && <Skeleton className="mx-2 h-3 w-10" />}
          <Skeleton className="mx-2 h-3 w-24" />
        </>
      )}
      {mode && !phone && <ModeMenu mode={mode} onConfigure={onConfigure} />}
      {model && <ModelMenu model={model} effort={effort} switches={switches} others={rest} onConfigure={onConfigure} />}
      {rest.length > 0 && !(phone && model) && <RestMenu options={rest} onConfigure={onConfigure} />}
      {(usage || end) && (
        <span className="ml-auto flex min-w-0 items-center gap-0.5">
          {end}
          {usage && (
            <Context used={usage.used} size={usage.size} limits={limits && limits.map(limitInWords)} {...context} />
          )}
        </span>
      )}
    </div>
  )
}

function ModeMenu({ mode, onConfigure }: { mode: Select; onConfigure: OnConfigure }) {
  return (
    <DropdownMenu>
      <SettingTrigger label={`${modeTitleOf(mode)}: ${modeNameOf(mode)}`}>
        <span className="truncate">{modeNameOf(mode)}</span>
        <ChevronDownIcon />
      </SettingTrigger>
      <DropdownMenuContent side="top" className="w-72">
        <Setting label={modeTitleOf(mode)} option={mode} onConfigure={onConfigure} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The settings that have no button of their own. */
function RestMenu({ options, onConfigure }: { options: SessionConfigOption[]; onConfigure: OnConfigure }) {
  const phone = useIsMobile()
  const label = "More settings"
  if (phone)
    return (
      <SettingSheet
        label={label}
        button={<SlidersHorizontalIcon />}
        title={label}
        pages={pagesOf(options, onConfigure)}
      >
        {({ go }) => <SeveralRows options={options} onConfigure={onConfigure} go={go} />}
      </SettingSheet>
    )
  return (
    <DropdownMenu>
      <SettingTrigger label={label}>
        <SlidersHorizontalIcon />
      </SettingTrigger>
      <DropdownMenuContent side="top" className="w-60">
        {options.map((option) =>
          option.type === "boolean" ? (
            <SwitchItem key={option.id} option={option} onConfigure={onConfigure} />
          ) : (
            <DropdownMenuSub key={option.id}>
              <SubTrigger name={option.name} value={nameOf(option)} />
              <DropdownMenuSubContent className="w-60">
                <Setting option={option} onConfigure={onConfigure} />
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
