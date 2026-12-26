export const REPORTS_TO = "support@veynode.com"

/** Mail programs get the whole mail as one address, and Windows passes on about 2000 characters. */
const MOST = 1900

type Report = { agent: string; why: string; answer?: string | undefined }

const textOf = ({ agent, why, answer }: Report) =>
  [why.trim(), `Agent: ${agent}`, answer && `Its answer:\n${answer}`].filter(Boolean).join("\n\n")

/** As it can be copied: all of it. */
export const reportText = (report: Report): string => `To: ${REPORTS_TO}\n\n${textOf(report)}`

/** The address that opens a mail with it. Of a long answer it has the beginning, or none of it. */
export function reportMail(report: Report): string {
  const mail = (one: Report) =>
    `mailto:${REPORTS_TO}?subject=${encodeURIComponent("Report about an AI answer")}&body=${encodeURIComponent(textOf(one).replaceAll("\n", "\r\n"))}`
  const longest = (text: string, to: (part: string) => string) => {
    // By characters: half of an emoji has no place in an address.
    const letters = [...text]
    let [fits, not] = [0, letters.length]
    while (fits < not) {
      const half = Math.ceil((fits + not) / 2)
      if (to(`${letters.slice(0, half).join("")}…`).length <= MOST) fits = half
      else not = half - 1
    }
    return fits && to(`${letters.slice(0, fits).join("")}…`)
  }
  const { answer, ...rest } = report
  const whole = mail(report)
  if (whole.length <= MOST) return whole
  return (
    (answer && longest(answer, (part) => mail({ ...rest, answer: part }))) ||
    (mail(rest).length <= MOST ? mail(rest) : longest(rest.why, (part) => mail({ ...rest, why: part })) || mail(rest))
  )
}
