import type { ChosenIcon } from "@veynode/protocol"
import {
  Button,
  Card,
  colorChoices,
  defaultColor,
  paints,
  Sticker,
  type StickerColor,
  type StickerKind,
} from "@veynode/ui"
import type { ReactNode } from "react"

import { lookOf } from "../../shell/look"

/** The stickers there are to choose from. Those of the app's own places are not among them. */
const KINDS: Partial<Record<StickerKind, string>> = {
  folder: "Folder",
  terminal: "Terminal",
  laptop: "Laptop",
  monitor: "Monitor",
  server: "Server",
  cpu: "Chip",
  cloud: "Cloud",
  doc: "Document",
  table: "Table",
  picture: "Picture",
  calendar: "Calendar",
  cards: "Cards",
  book: "Book",
  palette: "Palette",
  film: "Film",
  phone: "Phone",
  rocket: "Rocket",
  chart: "Chart",
  gauge: "Gauge",
  flask: "Flask",
  bug: "Bug",
  wrench: "Wrench",
  shield: "Shield",
  gamepad: "Gamepad",
}
/** What a computer can be. */
export const COMPUTERS: typeof KINDS = {
  laptop: "Laptop",
  monitor: "Monitor",
  mini: "Mini computer",
  server: "Server",
  vm: "Virtual machine",
  cloud: "Cloud",
}

/**
 * An icon to choose, and its color. `usual` is the one without a choice, which is told as null. `usualVaries`: it is
 * another one elsewhere, so that choosing it is a choice too.
 */
export function IconChoice(props: {
  icon: ChosenIcon | undefined
  kinds?: typeof KINDS
  usual: StickerKind
  usualVaries?: boolean
  onChoose: (icon: ChosenIcon | null) => void
}) {
  const { kinds = KINDS, usual, usualVaries = false, onChoose } = props
  const { kind, color } = lookOf(props.icon, usual)
  const choose = (look: { kind: StickerKind; color: StickerColor | undefined }) =>
    onChoose(look.kind === usual && !look.color && !usualVaries ? null : look)
  return (
    <div className="flex flex-col gap-3">
      <Grid label="Icon">
        {(Object.entries(kinds) as [StickerKind, string][]).map(([each, name]) => (
          <Choice key={each} name={name} chosen={each === kind} onChoose={() => choose({ kind: each, color })}>
            <Sticker kind={each} color={color} size={32} />
          </Choice>
        ))}
      </Grid>
      <Grid label="Color">
        {colorChoices.map((each) => (
          <Choice
            key={each}
            name={each}
            chosen={each === (color ?? defaultColor[kind])}
            onChoose={() => choose({ kind, color: each })}
          >
            <span
              className="size-6 rounded-full dark:ring-1 dark:ring-foreground/30"
              style={{ background: paints[each][0] }}
            />
          </Choice>
        ))}
      </Grid>
      <Button
        variant="secondary"
        disabled={usualVaries ? !props.icon : kind === usual && !color}
        onClick={() => onChoose(null)}
      >
        Use the default icon
      </Button>
    </div>
  )
}

function Grid({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Card role="group" aria-label={label} size="sm" className="grid grid-cols-6 gap-1 p-2">
      {children}
    </Card>
  )
}

function Choice(props: { name: string; chosen: boolean; onChoose: () => void; children: ReactNode }) {
  return (
    <Button
      variant="ghost"
      aria-label={props.name}
      aria-pressed={props.chosen}
      title={props.name}
      onClick={props.onChoose}
      className="px-0 capitalize [--control:48px] aria-pressed:bg-foreground/12"
    >
      {props.children}
    </Button>
  )
}
