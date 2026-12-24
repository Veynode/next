import type { SessionConfigOption, SessionConfigSelectOption } from "@veynode/protocol"
import {
  Button,
  DialogTrigger,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSubTrigger,
  DropdownMenuSwitchItem,
  DropdownMenuTrigger,
} from "@veynode/ui"
import { cn } from "cn"
import type { ComponentProps, ReactNode } from "react"

export type Select = Extract<SessionConfigOption, { type: "select" }>
export type Switch = Extract<SessionConfigOption, { type: "boolean" }>
export type OnConfigure = (configId: string, value: string | boolean) => void

/** The choices, out of their groups when they are in some. */
export const choicesOf = (option: Select): SessionConfigSelectOption[] =>
  option.options.flatMap((choice) => ("options" in choice ? choice.options : [choice]))

export const nameOf = (option: Select) =>
  choicesOf(option).find(({ value }) => value === option.currentValue)?.name ?? option.currentValue

const ASKS_LESS = /permission|approv|access|bypass|yolo|(accept|auto)[ _-]?edit/i

/**
 * What its mode is called. Mostly that is how much an agent does without asking. With some it is a role, such as to plan
 * or to find errors, which says nothing of that.
 */
export const modeTitleOf = (mode: Select) =>
  choicesOf(mode).some(({ value, name }) => ASKS_LESS.test(`${value} ${name}`)) ? "Permissions" : "Mode"

/** The mode that is chosen, beside that word: "Bypass permissions" does not say it again. */
export const modeNameOf = (mode: Select) => nameOf(mode).replace(/ permissions$/i, "")

/** The setting that is the agent's "mode", "model" or "thought_level". */
export const settingOf = (config: SessionConfigOption[], category: string): Select | undefined =>
  config.find((option): option is Select => option.type === "select" && option.category === category)

export type Choice = {
  value: string
  name: string
  description?: string | null | undefined
  icon?: ReactNode
  /** A word beside the name. */
  note?: string | undefined
  /** What the ones beside it have in common with it, as a heading over them. */
  group?: string | undefined
}

/** Those under one heading after another, in their order. */
export function inGroups(choices: Choice[]): [group: string | undefined, choices: Choice[]][] {
  const groups = new Map<string | undefined, Choice[]>()
  for (const choice of choices) {
    const known = groups.get(choice.group)
    if (known) known.push(choice)
    else groups.set(choice.group, [choice])
  }
  return [...groups]
}

/** A quiet button under the composer. */
export function SettingButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn(
        "min-w-0 shrink px-2 text-sm font-normal text-muted-foreground [&_svg:not([class*='size-'])]:size-3.5",
        className,
      )}
      {...props}
    />
  )
}

type SettingTriggerProps = {
  label: string
  /** For `openModels`. */
  isModel?: boolean | undefined
  sheet?: boolean
  className?: string | undefined
  children: ReactNode
}

/** What opens a setting's menu, or its sheet. */
export function SettingTrigger({ label, isModel = false, sheet = false, className, children }: SettingTriggerProps) {
  const Trigger = sheet ? DialogTrigger : DropdownMenuTrigger
  return (
    <Trigger aria-label={label} data-models={isModel ? "" : undefined} render={<SettingButton className={className} />}>
      {children}
    </Trigger>
  )
}

/** As if the person had pressed the button with the model under this composer. */
export const openModels = (composer: HTMLElement | null) =>
  composer?.querySelector<HTMLElement>("[data-models]")?.click()

/** The items of one setting, for inside a menu. */
export function Choices({
  label,
  value,
  choices,
  brief = false,
  onChoose,
}: {
  /** What to know before choosing. */
  label?: string | undefined
  value: string
  choices: Choice[]
  /** Only a line of what there is to know about each. */
  brief?: boolean
  onChoose: (value: string) => void
}) {
  const items = (some: Choice[]) =>
    some.map((choice) => <ChoiceItem key={choice.value} choice={choice} brief={brief} />)
  return (
    <DropdownMenuRadioGroup value={value} onValueChange={(chosen: string) => onChoose(chosen)}>
      {label && <DropdownMenuLabel>{label}</DropdownMenuLabel>}
      {inGroups(choices).map(([group, inside]) =>
        group === undefined ? (
          items(inside)
        ) : (
          <DropdownMenuGroup key={group}>
            <DropdownMenuLabel>{group}</DropdownMenuLabel>
            {items(inside)}
          </DropdownMenuGroup>
        ),
      )}
    </DropdownMenuRadioGroup>
  )
}

function ChoiceItem({ choice, brief }: { choice: Choice; brief: boolean }) {
  return (
    <DropdownMenuRadioItem
      value={choice.value}
      // The heading is found with it.
      label={choice.group && `${choice.group} ${choice.name}`}
      closeOnClick
    >
      {choice.icon}
      <span className="min-w-0">
        <span className="flex gap-2">
          <span className="truncate">{choice.name}</span>
          {choice.note && <span className="flex-none text-muted-foreground">{choice.note}</span>}
        </span>
        {choice.description && (
          <span className={cn("text-sm text-muted-foreground", brief ? "block truncate" : "line-clamp-3")}>
            {choice.description}
          </span>
        )}
      </span>
    </DropdownMenuRadioItem>
  )
}

type SettingProps = { label?: string; option: Select; onConfigure: OnConfigure }

/** All there is to choose for one setting, for inside a menu. */
export function Setting({ label, option, onConfigure }: SettingProps) {
  return (
    <Choices
      label={label}
      value={option.currentValue}
      choices={choicesOf(option)}
      onChoose={(value) => onConfigure(option.id, value)}
    />
  )
}

/** A menu in the menu, and what is chosen in it. */
export function SubTrigger({ icon, name, value }: { icon?: ReactNode; name: string; value?: string | undefined }) {
  return (
    <DropdownMenuSubTrigger value={value}>
      {icon}
      <span className="flex-none">{name}</span>
    </DropdownMenuSubTrigger>
  )
}

/** A setting that is on or off, for inside a menu, with what the agent says about it. */
export function SwitchItem({ option, onConfigure }: { option: Switch; onConfigure: OnConfigure }) {
  return (
    <DropdownMenuSwitchItem
      checked={option.currentValue}
      onCheckedChange={(checked) => onConfigure(option.id, checked)}
    >
      <span className="min-w-0 flex-1">
        <span className="block">{option.name}</span>
        {option.description && <span className="block text-sm text-muted-foreground">{option.description}</span>}
      </span>
    </DropdownMenuSwitchItem>
  )
}
