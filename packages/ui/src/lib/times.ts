/*
 * Times and days, written the same everywhere: English words, on the clock of this device. A page that is rendered
 * ahead has no device, so it must not show any: they all come from what a node said.
 */

const MINUTE = 60_000
const DATE = { month: "short", day: "numeric" } as const

const looks = {
  clock: { hour: "numeric", minute: "2-digit" },
  date: DATE,
  dateOfYear: { ...DATE, year: "numeric" },
  weekday: { weekday: "short" },
  month: { month: "short", year: "numeric" },
  hour: { hour: "numeric" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>

type Look = keyof typeof looks

/** Whether this device counts its hours to 12. A browser says what goes with its language, not what the system is set to. */
const countsToTwelve = () => new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 === true

/** The formats as they are at a moment. Each is made once: that is slow, and lists have hundreds of rows. */
export function timesAt(now: number, toTwelve: boolean) {
  const [today, year] = [new Date(now).setHours(0, 0, 0, 0), new Date(now).getFullYear()]
  const tomorrow = new Date(today).setDate(new Date(today).getDate() + 1)
  const hours = toTwelve ? ({ hourCycle: "h12" } as const) : ({ hourCycle: "h23", hour: "2-digit" } as const)
  const made: { [look in Look]?: Intl.DateTimeFormat } = {}
  const write = (look: Look, at: number) => {
    const options: Intl.DateTimeFormatOptions = looks[look]
    made[look] ??= new Intl.DateTimeFormat("en-US", options.hour ? { ...options, ...hours } : options)
    return made[look].format(at)
  }
  const isToday = (at: number) => at >= today && at < tomorrow
  const clock = (at: number) => write("clock", at)
  const date = (at: number) => write(new Date(at).getFullYear() === year ? "date" : "dateOfYear", at)
  const whole = (at: number) => `${date(at)}, ${clock(at)}`
  return {
    isToday,
    clock,
    date,
    whole,
    time: (at: number) => (isToday(at) ? clock(at) : whole(at)),
    when: (at: number) => (isToday(at) ? clock(at) : date(at)),
    weekday: (at: number) => write("weekday", at),
    month: (at: number) => (new Date(at).getFullYear() === year ? undefined : write("month", at)),
    hour: (at: number) => write("hour", at),
  }
}

let made: { at: number; times: ReturnType<typeof timesAt> } | undefined

/** Not for good: the day ends, and people travel. */
function times() {
  const now = Date.now()
  const since = now - (made?.at ?? 0)
  if (!made || since < 0 || since > MINUTE || !made.times.isToday(now))
    made = { at: now, times: timesAt(now, countsToTwelve()) }
  return made.times
}

/** The time alone: "15:40" or "3:40 PM", as this device has it. */
export const clockOf = (at: number): string => times().clock(at)

/** The hour alone: "15" or "3 PM". */
export const hourOf = (at: number): string => times().hour(at)

/** "Dec 24", with its year only when that is another one. */
export const dateOf = (at: number): string => times().date(at)

/** "Thu". */
export const weekdayOf = (at: number): string => times().weekday(at)

/** "Dec 24, 09:00". */
export const dateAndTimeOf = (at: number): string => times().whole(at)

/** "15:40", or "Dec 24, 09:00" on another day. */
export const timeOf = (at: number): string => times().time(at)

/** The same in a sentence: "at 15:40", or "on Dec 24, 09:00". */
export const atTimeOf = (at: number): string => `${times().isToday(at) ? "at" : "on"} ${timeOf(at)}`

/** For a list: "15:40", or "Dec 24" on another day. */
export const whenOf = (at: number): string => times().when(at)

/** The same in eight letters at most: of another year only the month, "Dec 2025". */
export const shortWhenOf = (at: number): string => times().month(at) ?? whenOf(at)
