/** As a list says it: the time of something from today, the day of anything before, with its year if it is another. */
export function whenOf(at: number): string {
  const date = new Date(at)
  const now = new Date()
  if (date.toDateString() === now.toDateString())
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric"
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year })
}

/** The day and the time. */
export const momentOf = (at: number): string =>
  new Date(at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })

/** The same in eight letters at most: of another year only the month. */
export function monthOf(at: number): string {
  const date = new Date(at)
  return date.getFullYear() === new Date().getFullYear()
    ? whenOf(at)
    : date.toLocaleDateString("en-US", { month: "short", year: "numeric" })
}
