import { useId, useMemo } from "react"

import { faceColor, stickerRing, type FaceLook, uniqueIds } from "./look"
import { screenFace, tileTint, type Mood } from "./screen-face"

/**
 * A group's face: one circle, its ground a gradient mixed from the members' own tile tints, and up to three leaning
 * faces seated at fixed places (1, 2 or 3 members; the second of a pair and the second of a trio are mirrored). It is a
 * round sticker, like a single Bot's face.
 */
const seats = {
  1: { at: [[24, 4, 85.7]], flip: [false], paint: [0] },
  2: {
    at: [
      [-6.7, 10.4, 74],
      [32.7, 7.4, 74],
    ],
    flip: [true, false],
    paint: [0, 1],
  },
  3: {
    at: [
      [-1.9, 21.3, 68],
      [33.9, 21.3, 68],
      [17.6, -11.7, 68],
    ],
    flip: [false, true, false],
    paint: [2, 0, 1],
  },
} as const

/** @public */
export type GroupMember = { look: FaceLook; mood?: Mood | undefined }

function groundOf(members: GroupMember[]) {
  const [a, b, c] = members.map((m) => tileTint(faceColor(m.look.tone)))
  if (!a) return "var(--muted)"
  if (!b) return `radial-gradient(circle at 74% 22%, ${a[0]}, ${a[1]} 63%)`
  const lit = c ? c[0] : `color-mix(in oklab, ${a[0]}, ${b[0]})`
  return [
    `radial-gradient(circle at 50% 12%, ${lit} 0%, transparent 55%)`,
    ...(c ? [`radial-gradient(circle at 50% 22%, ${c[1]} 0%, transparent 62%)`] : []),
    `linear-gradient(90deg, ${a[1]} 18%, ${b[1]} 82%)`,
  ].join(", ")
}

function SeatedFace({ member }: { member: GroupMember }) {
  const { look, mood = "idle" } = member
  const suffix = useId().replace(/[^\w-]/g, "")
  const svg = useMemo(
    () =>
      uniqueIds(
        screenFace({
          head: look.head,
          accessory: look.accessory,
          color: faceColor(look.tone),
          mood,
          animated: mood !== "idle",
          peek: false,
          lean: true,
          seed: look.seed,
        }),
        suffix,
      ),
    [suffix, look.head, look.accessory, look.tone, look.seed, mood],
  )
  return <span aria-hidden className="absolute inset-0 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
}

/** @public */
export function GroupFace({ members, size = 40 }: { members: GroupMember[]; size?: number | undefined }) {
  const shown = members.slice(0, 3)
  const seat = shown.length ? seats[shown.length as 1 | 2 | 3] : undefined
  return (
    <span
      aria-hidden
      data-sticker="face"
      className="relative block shrink-0 overflow-hidden rounded-full"
      style={{
        width: size,
        height: size,
        background: groundOf(shown),
        boxShadow: stickerRing(size),
        transform: "rotate(-5deg) scale(.9)",
      }}
    >
      {shown.length === 1 && (
        <span
          className="absolute rounded-full border border-dashed border-(--faint)"
          style={{ left: "14%", top: "33%", width: "31.25%", height: "31.25%" }}
        />
      )}
      {seat?.paint.map((i) => {
        const at = seat.at[i]
        const member = shown[i]
        if (!at || !member) return null
        const [left, top, w] = at
        return (
          <span
            key={member.look.seed}
            className="absolute"
            style={{
              left: `${left}%`,
              top: `${top}%`,
              width: `${w}%`,
              height: `${w}%`,
              transform: seat.flip[i] ? "scaleX(-1)" : undefined,
            }}
          >
            <SeatedFace member={member} />
          </span>
        )
      })}
    </span>
  )
}
