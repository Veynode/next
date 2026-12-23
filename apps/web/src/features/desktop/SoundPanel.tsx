import { useMode } from "@veynode/navigation/react"
import {
  Action,
  Actions,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Item,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Slider,
  Switch,
  SwitchAction,
} from "@veynode/ui"
import { CheckIcon, MicIcon, Volume1Icon, Volume2Icon, VolumeXIcon } from "lucide-react"
import type { ReactNode, RefObject } from "react"

import { Group } from "./Choice"
import type { DeviceChoice, Hearing, Speaking } from "./use-sound"

type Sounds = {
  /** Of the computer. */
  name: string
  sound: Hearing | undefined
  microphone: Speaking | undefined
  askForDevices: () => void
}
type SoundPanelProps = Sounds & {
  /** Its button is in the bar of a full screen, which has a handle under it. */
  inBar: boolean
  /** Where the keys go, which it gives back. */
  field: RefObject<HTMLElement | null>
}

/**
 * A button for all that is about sound: what is on, how loud, and through which device. It opens something like a menu,
 * and on a phone a drawer.
 */
export function SoundPanel({ inBar, field, ...sounds }: SoundPanelProps) {
  const phone = useMode() === "stack"
  const { sound, microphone } = sounds
  if (!sound && !microphone) return undefined
  const isHeard = sound?.on === true && sound.volume > 0
  const isOn = isHeard || microphone?.on === true
  const button = (
    <Button
      // That somebody can hear the person must be seen from outside.
      variant={isOn ? "default" : "secondary"}
      data-on={isOn ? "" : undefined}
      size="icon"
      className="flex-none [--control:40px]"
      aria-label={microphone?.on ? "Sound, the microphone is on" : "Sound"}
      title="Sound"
    />
  )
  const icon = microphone?.on ? (
    <MicIcon />
  ) : !isHeard ? (
    <VolumeXIcon />
  ) : sound.volume < 50 ? (
    <Volume1Icon />
  ) : (
    <Volume2Icon />
  )
  if (phone)
    return (
      <Dialog>
        <DialogTrigger render={button}>{icon}</DialogTrigger>
        <DialogContent>
          <DialogHeader className="pr-10">
            <DialogTitle className="leading-normal">Sound</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Cards {...sounds} />
          </div>
        </DialogContent>
      </Dialog>
    )
  return (
    <Popover>
      <PopoverTrigger render={button}>{icon}</PopoverTrigger>
      <PopoverContent
        align={inBar ? "center" : "end"}
        sideOffset={inBar ? 18 : 8}
        aria-label="Sound"
        className="max-h-(--available-height) w-68 overflow-y-auto overscroll-contain p-1.5"
        // With fingers that would bring up the keyboard.
        finalFocus={() => (matchMedia("(pointer: fine)").matches ? field.current : true)}
      >
        <Menu {...sounds} />
      </PopoverContent>
    </Popover>
  )
}

const volumeOf = (sound: Hearing) => ({
  value: sound.on ? sound.volume : 0,
  onValueChange: sound.setVolume,
  format: { style: "unit", unit: "percent" } as const,
  largeStep: 10,
  children: "Volume",
})

/** `of`: what a device without a name is called, with a number. */
const devicesOf = (of: string, { all, value, choose }: DeviceChoice, askForDevices: () => void) => [
  { id: "", name: "System default", chosen: value === "", onClick: () => choose("") },
  ...all.map(({ id, name }, index) => ({
    id,
    name: name || `${of} ${index + 1}`,
    chosen: value === id,
    onClick: () => choose(id),
  })),
  ...(all.length === 0 && "mediaDevices" in navigator
    ? [
        {
          id: "others",
          name: "Show other devices",
          detail: "The browser asks for the microphone first",
          onClick: askForDevices,
        },
      ]
    : []),
]
type DeviceRow = ReturnType<typeof devicesOf>[number]

/** For a finger. */
function Cards({ name, sound, microphone, askForDevices }: Sounds) {
  const devices = (title: string, rows: DeviceRow[]) => (
    <Group title={title} className="grid-cols-1">
      <Actions>
        {rows.map(({ id, ...row }) => (
          <Action key={id} {...row} />
        ))}
      </Actions>
    </Group>
  )
  return (
    <>
      {sound && (
        <Actions>
          <SwitchAction name="Sound" detail={`What ${name} plays`} checked={sound.on} onChange={sound.turn} />
          <div role="listitem">
            <Item size="sm">
              <Slider {...volumeOf(sound)} className="font-medium" />
            </Item>
          </div>
        </Actions>
      )}
      {sound?.speaker && devices("Play on", devicesOf("Speaker", sound.speaker, askForDevices))}
      {microphone && (
        <>
          <Actions>
            <SwitchAction
              name="Microphone"
              detail={`${name} hears you`}
              checked={microphone.on}
              onChange={microphone.turn}
            />
          </Actions>
          {devices("Speak into", devicesOf("Microphone", microphone.device, askForDevices))}
        </>
      )}
    </>
  )
}

/** As in a menu. */
const ROW =
  "flex min-h-[calc(36px+var(--finger))] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm hover:bg-accent"

function Menu({ sound, microphone, askForDevices }: Sounds) {
  const devices = (title: string, rows: DeviceRow[]) => (
    <div role="group" aria-label={title}>
      <p className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">{title}</p>
      {rows.map(({ id, name, chosen, detail, onClick }) => (
        <button
          key={id}
          type="button"
          data-wide
          title={detail ?? name}
          aria-pressed={chosen}
          onClick={onClick}
          className={ROW}
        >
          <span className="min-w-0 flex-1 truncate">{name}</span>
          {chosen && <CheckIcon className="size-4 flex-none" />}
        </button>
      ))}
    </div>
  )
  const part = (children: ReactNode) => (
    <div className="-mx-1.5 border-t px-1.5 py-1.5 first:border-t-0 first:pt-0 last:pb-0">{children}</div>
  )
  return (
    <>
      {sound &&
        part(
          <>
            <SwitchRow name="Sound" checked={sound.on} onChange={sound.turn} />
            <Slider {...volumeOf(sound)} className="px-2.5 pt-1 pb-0.5 text-xs text-muted-foreground" />
          </>,
        )}
      {sound?.speaker && part(devices("Play on", devicesOf("Speaker", sound.speaker, askForDevices)))}
      {microphone &&
        part(
          <>
            <SwitchRow name="Microphone" checked={microphone.on} onChange={microphone.turn} />
            {devices("Speak into", devicesOf("Microphone", microphone.device, askForDevices))}
          </>,
        )}
    </>
  )
}

function SwitchRow({ name, checked, onChange }: { name: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={ROW}>
      <span className="flex-1">{name}</span>
      <Switch checked={checked} onCheckedChange={(to) => onChange(to)} />
    </label>
  )
}
