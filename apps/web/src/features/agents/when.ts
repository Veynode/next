/** A day, as the lists write it: with its year only when that is another one. */
export const dayOf = (at: number) => {
  const date = new Date(at)
  const year = date.getFullYear() === new Date().getFullYear() ? undefined : ("numeric" as const)
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year })
}

/** The time of something from today, the day of anything before. */
export const whenOf = (at: number) =>
  new Date(at).toDateString() === new Date().toDateString()
    ? new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : dayOf(at)
