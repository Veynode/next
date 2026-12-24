import {
  Actions,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuFilter,
  DropdownMenuSearch,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  PageRow,
  Shine,
  useIsMobile,
} from "@veynode/ui"
import { ChevronDownIcon } from "lucide-react"
import type { SessionConfigOption } from "@veynode/protocol"
import { Fragment, type ReactNode } from "react"

import {
  type Choice,
  Choices,
  choicesOf,
  nameOf,
  type OnConfigure,
  type Select,
  SettingTrigger,
  SubTrigger,
  type Switch,
  SwitchItem,
} from "./choices"
import { DEFAULT, modelsOf } from "./models"
import { ChoiceRows, pagesOf, SearchedRows, SettingSheet, SeveralRows, SwitchRow } from "./SettingSheet"
import { isUltracode } from "./ultracode"

const ABOUT_EFFORT = "Higher effort is more thorough, but takes longer and uses your limits faster."
const SEARCH = "Search models"
const NONE_FOUND = "No model has this name"

export type ModelMenuProps = {
  model: Select
  /** How hard it thinks. Not every model can be told. */
  effort: Select | undefined
  /** What else belongs to the model, on or off: Claude Code's Ultracode. */
  switches: Switch[]
  /** The settings that have no button of their own. On a phone there is no room for one more, so its sheet has them. */
  others: SessionConfigOption[]
  onConfigure: OnConfigure
}

/** The model and how it works, behind one button. */
export function ModelMenu(props: ModelMenuProps) {
  const { model, effort, switches, onConfigure } = props
  const phone = useIsMobile()
  const models = modelsOf(model)
  const chooseModel = (value: string) => onConfigure(model.id, value)
  // Beside a model's name, "Default" would say that the model is the default.
  const level = effort && effort.currentValue !== DEFAULT && nameOf(effort)
  const on = switches.filter((s) => s.currentValue)
  const named = [level, ...on.map(({ name }) => name)].filter(Boolean).join(" · ")
  const label = ["Model:", models.name, named].join(" ").trim()
  const how = named && (
    <span className="max-w-full truncate">
      {level}
      {on.map((option, i) => (
        <Fragment key={option.id}>
          {(level || i > 0) && " · "}
          {isUltracode(option) ? <Shine>{option.name}</Shine> : option.name}
        </Fragment>
      ))}
    </span>
  )
  if (phone) return <ModelSheet {...props} label={label} name={models.name} how={how} />

  const older = <Choices value={models.value} choices={models.more} onChoose={chooseModel} />
  const extras = switches.map((option) => <SwitchItem key={option.id} option={option} onConfigure={onConfigure} />)
  return (
    <DropdownMenu>
      <SettingTrigger label={label} isModel>
        <span className="truncate text-foreground">{models.name}</span>
        {how}
        <ChevronDownIcon />
      </SettingTrigger>
      <DropdownMenuContent side="top" className={models.search ? "w-max max-w-80 min-w-60" : "w-60"}>
        <Choices value={models.value} choices={models.first} onChoose={chooseModel} />
        {(effort || extras.length > 0) && <DropdownMenuSeparator />}
        {effort ? (
          <DropdownMenuSub>
            <SubTrigger name={effort.name} value={nameOf(effort)} />
            <DropdownMenuSubContent className="w-72 max-w-(--available-width)">
              <Choices
                label={ABOUT_EFFORT}
                value={effort.currentValue}
                choices={choicesOf(effort)}
                onChoose={(value) => onConfigure(effort.id, value)}
              />
              {extras.length > 0 && <DropdownMenuSeparator />}
              {extras}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : (
          extras
        )}
        {models.more.length > 0 && (
          <>
            <DropdownMenuSeparator />
            {models.search ? (
              <DropdownMenuFilter>
                <DropdownMenuSub>
                  <SubTrigger name="All models" />
                  <DropdownMenuSubContent className="flex max-h-[min(26rem,var(--available-height))] w-80 max-w-(--available-width) flex-col overflow-hidden">
                    <DropdownMenuSearch label={SEARCH} empty={NONE_FOUND}>
                      {older}
                    </DropdownMenuSearch>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </DropdownMenuFilter>
            ) : (
              <DropdownMenuSub>
                <SubTrigger name="More models" value={models.more.find(({ value }) => value === models.value)?.name} />
                <DropdownMenuSubContent className="w-56">{older}</DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The same for a finger. */
function ModelSheet({
  model,
  effort,
  switches,
  others,
  onConfigure,
  label,
  name,
  how,
}: ModelMenuProps & { label: string; name: string; how: ReactNode }) {
  const models = modelsOf(model)
  const extras = switches.length > 0 && (
    <Actions>
      {switches.map((option) => (
        <SwitchRow key={option.id} option={option} onConfigure={onConfigure} />
      ))}
    </Actions>
  )
  const rows = (choices: Choice[], close: () => void) => ({
    value: models.value,
    choices,
    onChoose: (value: string) => {
      close()
      onConfigure(model.id, value)
    },
  })
  const more = models.search ? "All models" : "More models"
  return (
    <SettingSheet
      label={label}
      isModel
      // It is the one that gives way: `how` goes first, as a whole, since the sheet has it. It wraps out of sight.
      className="shrink-99"
      button={
        <span className="flex h-5 min-w-0 flex-wrap gap-x-1.5 overflow-hidden leading-5">
          <span className="max-w-full truncate text-foreground">{name}</span>
          {how}
        </span>
      }
      title={model.name}
      pages={{
        ...pagesOf(others, onConfigure),
        ...(effort && {
          effort: {
            title: effort.name,
            content: (close) => (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">{ABOUT_EFFORT}</p>
                <ChoiceRows
                  value={effort.currentValue}
                  choices={choicesOf(effort)}
                  onChoose={(value) => {
                    close()
                    onConfigure(effort.id, value)
                  }}
                />
                {extras}
              </div>
            ),
          },
        }),
        ...(models.more.length > 0 && {
          more: {
            title: more,
            tall: models.search,
            content: (close) =>
              models.search ? (
                <SearchedRows label={SEARCH} empty={NONE_FOUND} {...rows(models.more, close)} />
              ) : (
                <ChoiceRows {...rows(models.more, close)} />
              ),
          },
        }),
      }}
    >
      {({ close, go }) => (
        <>
          {models.first.length > 0 && <ChoiceRows {...rows(models.first, close)} />}
          {effort ? (
            <Actions>
              <PageRow name={effort.name} value={nameOf(effort)} onClick={() => go("effort")} />
            </Actions>
          ) : (
            extras
          )}
          {models.more.length > 0 && (
            <Actions>
              <PageRow
                name={more}
                value={models.search ? undefined : models.more.find(({ value }) => value === models.value)?.name}
                onClick={() => go("more")}
              />
            </Actions>
          )}
          {others.length > 0 && <SeveralRows options={others} onConfigure={onConfigure} go={go} />}
        </>
      )}
    </SettingSheet>
  )
}
