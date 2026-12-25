import { useId } from "react"

const CASE = "M280 0C284 254 273 265 0 265S-284 254 -280 0S-265 -265 0 -265S276 -254 280 0Z"
const SCREEN = "M222 -36C222 111 210 120 4 120S-214 111 -214 -36S-202 -192 4 -192S222 -183 222 -36Z"
const STALK = "M8 -242C10 -290 22 -314 52 -338"

/** Veynode's logo, a small computer as a sticker: the same as in `public/`. */
export function Logo({ size }: { size: number }) {
  const id = useId()
  return (
    <svg role="img" aria-label="Veynode" width={size} height={size} viewBox="0 0 1024 1024" fill="none">
      <defs>
        <linearGradient id={`${id}ground`} x2="0" y2="1">
          <stop stopColor="#5DB4FF" />
          <stop offset="1" stopColor="#1668F0" />
        </linearGradient>
        <linearGradient id={`${id}case`} x2="0" y2="1">
          <stop stopColor="#FFF6E2" />
          <stop offset=".45" stopColor="#FFEAC6" />
          <stop offset="1" stopColor="#FBDCAB" />
        </linearGradient>
        <linearGradient id={`${id}screen`} x2="0" y2="1">
          <stop stopColor="#26376B" />
          <stop offset="1" stopColor="#131C3D" />
        </linearGradient>
        <clipPath id={`${id}tile`}>
          <rect width="1024" height="1024" rx="229" />
        </clipPath>
        <clipPath id={`${id}in-case`}>
          <path d={CASE} />
        </clipPath>
        <clipPath id={`${id}in-screen`}>
          <path d={SCREEN} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}tile)`}>
        <rect width="1024" height="1024" fill={`url(#${id}ground)`} />
        <g transform="translate(520 700) rotate(-9) scale(1.3)" strokeLinecap="round" strokeLinejoin="round">
          {/* Its shadow, and the white edge along which it is cut. */}
          {["#0A1C44", "#FFF"].map((color) => (
            <g
              key={color}
              stroke={color}
              strokeWidth="92"
              {...(color !== "#FFF" && { opacity: 0.16, transform: "translate(3 14)" })}
            >
              <path d={CASE} fill={color} />
              <path d={STALK} strokeWidth="122" />
              <circle cx="62" cy="-352" r="40" fill={color} />
            </g>
          ))}
          <path d={STALK} stroke="#FBDCAB" strokeWidth="30" />
          <circle cx="62" cy="-352" r="40" fill="#FF9D2E" />
          <ellipse cx="50" cy="-366" rx="13" ry="9" transform="rotate(-35 50 -366)" fill="#FFF" opacity=".75" />
          <path d={CASE} fill={`url(#${id}case)`} />
          <path d="M-400 206Q0 222 400 206V400H-400Z" clipPath={`url(#${id}in-case)`} fill="#EFC68C" />
          <path d="M-238 -150Q-232 -222 -160 -232" stroke="#FFF" strokeOpacity=".8" strokeWidth="22" />
          <path d={SCREEN} fill={`url(#${id}screen)`} stroke="#EFC68C" strokeWidth="12" />
          <path d="M-120 -260H10L-150 260H-280Z" clipPath={`url(#${id}in-screen)`} fill="#FFF" opacity=".07" />
          <g fill="#FFFAF0">
            <rect x="-112" y="-98" width="48" height="113" rx="24" />
            <rect x="72" y="-98" width="48" height="113" rx="24" />
          </g>
          <path d="M-31 16Q4 62 39 16" stroke="#FFFAF0" strokeWidth="17" />
          <g fill="#FF7F86">
            <ellipse cx="-152" cy="35" rx="40" ry="26" />
            <ellipse cx="160" cy="35" rx="40" ry="26" />
          </g>
          <circle cx="-172" cy="166" r="19" fill="#FF9D2E" />
          <rect x="62" y="156" width="138" height="20" rx="10" fill="#1A2650" />
        </g>
      </g>
    </svg>
  )
}
