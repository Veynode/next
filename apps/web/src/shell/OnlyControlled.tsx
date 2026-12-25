import { Actions, Item, ItemActions, ItemContent, ItemDescription, ItemTitle, Switch } from "@veynode/ui"

type OnlyControlledProps = { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }

/** Whether a computer that is being added is only controlled. */
export const OnlyControlled = ({ checked, onChange, disabled }: OnlyControlledProps) => (
  <Actions>
    <div role="listitem" className="relative text-left">
      <Item size="sm">
        <ItemContent className="min-w-0">
          <ItemTitle>Only to be controlled</ItemTitle>
          <ItemDescription>It cannot use your other devices</ItemDescription>
        </ItemContent>
        <ItemActions className="flex-none">
          <Switch aria-label="Only to be controlled" checked={checked} onCheckedChange={onChange} disabled={disabled} />
        </ItemActions>
      </Item>
    </div>
  </Actions>
)
