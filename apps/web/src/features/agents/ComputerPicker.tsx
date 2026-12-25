import { SettingButton } from "@veynode/chat"
import { Picker } from "@veynode/ui"
import { ChevronDownIcon } from "lucide-react"

import type { Place } from "../../data/nodes"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { computerName } from "./folder-name"

type ComputerPickerProps = {
  places: Place[]
  value: Place
  /** Undefined: the one this page comes from. */
  onChange: (id: string | undefined) => void
}

const HERE = "here"

const isAway = ({ view }: Place) => view.status !== "online"
const labelOf = (place: Place) => (isAway(place) ? `${computerName(place)} (not connected)` : computerName(place))

/** The computer a new chat works on. One that is not connected is there to see, not to choose. */
export function ComputerPicker({ places, value, onChange }: ComputerPickerProps) {
  return (
    <Picker
      title="Work on"
      button={<SettingButton className="gap-1.5" aria-label={`Computer: ${labelOf(value)}`} />}
      choices={places.map((place) => ({
        id: place.id ?? HERE,
        name: labelOf(place),
        icon: <ComputerIcon place={place} size={20} />,
        disabled: isAway(place),
      }))}
      value={value.id ?? HERE}
      onChoose={(id) => onChange(id === HERE ? undefined : id)}
      align="start"
      className="w-64"
    >
      <ComputerIcon place={value} size={20} />
      <span className="truncate">{computerName(value)}</span>
      <ChevronDownIcon />
    </Picker>
  )
}
