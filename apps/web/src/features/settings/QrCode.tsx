import { encode } from "uqr"

import { Logo } from "../../shell/Logo"

/** Across the middle, in dots: some 6 % of the code, and this correction makes up for 15. More of it makes the dots small. */
const LOGO = 9
const BORDER = 3
/** The three squares in its corners, by which a camera finds it. */
const EYE = 7

/** With the logo in its middle. Dark on light also in the dark, as not every camera reads the other way round. */
export function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 0 })
  const middle = (at: number) => Math.abs(at - (size - 1) / 2) <= LOGO / 2
  const inEye = (x: number, y: number) => (x < EYE || x >= size - EYE) && (y < EYE || (y >= size - EYE && x < EYE))
  const eyes = [
    [0, 0],
    [size - EYE, 0],
    [0, size - EYE],
  ] as const
  return (
    <div className="relative grid size-60 place-items-center rounded-2xl bg-white">
      <svg
        role="img"
        aria-label="Code to scan"
        viewBox={`${-BORDER} ${-BORDER} ${size + 2 * BORDER} ${size + 2 * BORDER}`}
        className="size-full"
        fill="#16181d"
      >
        {data.flatMap((row, y) =>
          row.flatMap((isDark, x) =>
            isDark && !inEye(x, y) && !(middle(x) && middle(y))
              ? [<circle key={`${x} ${y}`} cx={x + 0.5} cy={y + 0.5} r={0.46} />]
              : [],
          ),
        )}
        {eyes.map(([x, y]) => (
          <g key={`${x} ${y}`}>
            <rect
              x={x + 0.5}
              y={y + 0.5}
              width={EYE - 1}
              height={EYE - 1}
              rx={1.8}
              fill="none"
              stroke="#16181d"
              strokeWidth={1}
            />
            <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.9} />
          </g>
        ))}
      </svg>
      <span className="absolute">
        <Logo size={44} />
      </span>
    </div>
  )
}
