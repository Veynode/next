import type { GraphLine, GraphRow } from "./graph"

const LANE = 12
/** More lines beside each other than this would leave no room for the words: they fall together in the last one. */
const MOST_LANES = 7
/** How many colors there are, `--lane-0` and so on. */
const COLORS = 6

const lanesOf = ({ dot, into, past, out }: GraphRow) =>
  Math.max(...[dot, ...into, ...past, ...out].map(({ lane }) => lane + 1))

/** How wide the graph of these rows is. */
export const graphWidth = (rows: GraphRow[]): number =>
  LANE *
  Math.min(
    MOST_LANES,
    rows.reduce((most, row) => Math.max(most, lanesOf(row)), 1),
  )

const x = ({ lane }: GraphLine) => LANE * (Math.min(lane, MOST_LANES - 1) + 0.5)
const stroke = ({ color }: GraphLine) => `var(--lane-${color % COLORS})`

type GraphProps = { row: GraphRow; width: number; height: number; merge: boolean }

/** The graph beside one commit. The lines meet those of the rows above and below. As a style: a button has a size for icons. */
export function Graph({ row, width, height, merge }: GraphProps) {
  const { dot, into, past, out } = row
  const middle = height / 2
  const at = x(dot)
  const line = (from: number, y1: number, to: number, y2: number) =>
    from === to ? `M${from} ${y1}V${y2}` : `M${from} ${y1}C${from} ${(y1 + y2) / 2} ${to} ${(y1 + y2) / 2} ${to} ${y2}`
  return (
    <svg aria-hidden style={{ width, height }} className="flex-none" fill="none" strokeWidth={2}>
      {past.map((one) => (
        <path key={`past-${one.lane}`} d={line(x(one), 0, x(one), height)} stroke={stroke(one)} />
      ))}
      {into.map((one) => (
        <path key={`into-${one.lane}`} d={line(x(one), 0, at, middle)} stroke={stroke(one)} />
      ))}
      {out.map((one) => (
        <path key={`out-${one.lane}`} d={line(at, middle, x(one), height)} stroke={stroke(one)} />
      ))}
      <circle cx={at} cy={middle} r={4} fill={merge ? "var(--background)" : stroke(dot)} stroke={stroke(dot)} />
    </svg>
  )
}
