import { Dice5Icon, PencilIcon } from "lucide-react"
import { cn } from "cn"

import { Button } from "../primitives/button"
import { Popover, PopoverContent, PopoverTrigger } from "../primitives/popover"
import {
  avatarColors,
  faceAccessories,
  faceHeads,
  lookColors,
  type AvatarColorName,
  type FaceAccessory,
  type FaceHead,
} from "./avatar"
import { BotFace } from "./BotFace"
import { FaceThumb } from "./FaceThumb"
import type { FaceLook } from "./look"
import { headShape } from "./screen-face"

const headNames: Record<FaceHead, string> = {
  soft: "Rounded square",
  round: "Round",
  pill: "Pill",
  egg: "Egg",
  dome: "Helmet",
  wide: "Wide",
  box: "Box",
  cloud: "Cloud",
}
const accessoryNames: Record<FaceAccessory, string> = {
  none: "No accessory",
  antenna: "Antenna",
  twin: "Two antennas",
  sprout: "Sprout",
  leaf: "Leaf",
  cat: "Cat ears",
  beret: "Beret",
  propeller: "Propeller",
  bow: "Bow",
  ears: "Ears",
  headphones: "Headphones",
  glasses: "Glasses",
}
const colorNames: Record<AvatarColorName, string> = {
  blue: "Blue",
  teal: "Teal",
  green: "Green",
  yellow: "Yellow",
  orange: "Orange",
  pink: "Pink",
  purple: "Purple",
  black: "Black",
}
const paint = (color: string) => (color === "#18181b" ? "var(--foreground)" : color)
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)] as T

/** A choice, chosen or not. */
const chip = (on: boolean) =>
  cn(
    "grid aspect-square place-items-center rounded-md outline-none transition-colors",
    on ? "bg-foreground/10" : "hover:bg-foreground/5",
  )

type AvatarPickerProps = {
  look: FaceLook
  onLook: (look: FaceLook) => void
  /** The preview's size. Default 80. */
  size?: number | undefined
}

/**
 * Choosing a Bot's face: one button showing the face with a pencil, opening a panel with heads (silhouettes),
 * accessories (faces) and colours; Random at its top picks all three.
 * @public
 */
export function AvatarPicker({ look, onLook, size = 80 }: AvatarPickerProps) {
  const set = (patch: Partial<FaceLook>) => onLook({ ...look, ...patch })
  const color = avatarColors[lookColors.indexOf(look.tone)] ?? "#328cff"
  return (
    <Popover>
      <PopoverTrigger
        aria-label="Change avatar"
        className="group relative grid w-fit place-items-center rounded-full p-2 outline-none"
      >
        <BotFace look={look} size={size} />
        <span className="absolute right-0 bottom-0 grid size-6 place-items-center rounded-full bg-background text-muted-foreground ring-1 ring-border">
          <PencilIcon className="size-3.5" />
        </span>
      </PopoverTrigger>
      <PopoverContent className="flex flex-col gap-4" align="center">
        <div className="-mb-1 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Avatar</span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() =>
              onLook({ ...look, tone: pick(lookColors), head: pick(faceHeads), accessory: pick(faceAccessories) })
            }
          >
            <Dice5Icon data-icon="inline-start" />
            Random
          </Button>
        </div>
        <div role="radiogroup" aria-label="Head" className="grid grid-cols-8 gap-1">
          {faceHeads.map((head) => (
            <button
              key={head}
              type="button"
              role="radio"
              aria-checked={look.head === head}
              aria-label={headNames[head]}
              title={headNames[head]}
              onClick={() => set({ head })}
              className={chip(look.head === head)}
            >
              <svg viewBox="0 0 64 64" className="size-5" aria-hidden>
                <path
                  d={headShape(head).path}
                  style={{
                    fill: look.head === head ? paint(color) : `color-mix(in srgb, ${paint(color)} 30%, var(--border))`,
                  }}
                />
              </svg>
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label="Accessory" className="grid grid-cols-6 gap-2">
          {faceAccessories.map((accessory) => (
            <button
              key={accessory}
              type="button"
              role="radio"
              aria-checked={look.accessory === accessory}
              aria-label={accessoryNames[accessory]}
              title={accessoryNames[accessory]}
              onClick={() => set({ accessory })}
              className={chip(look.accessory === accessory)}
            >
              <FaceThumb look={{ ...look, accessory }} size={36} />
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label="Color" className="flex justify-between">
          {lookColors.map((tone, i) => {
            const on = look.tone === tone
            return (
              <button
                key={tone}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`Avatar color: ${colorNames[tone]}`}
                onClick={() => set({ tone })}
                className={cn(
                  "grid size-8 place-items-center rounded-full outline-none",
                  on && "ring-2 ring-foreground/70 ring-offset-2 ring-offset-popover",
                )}
              >
                <span className="size-6 rounded-full" style={{ background: paint(avatarColors[i] ?? "#328cff") }} />
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
