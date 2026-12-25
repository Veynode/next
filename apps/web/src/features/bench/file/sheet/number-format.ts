/** The formats that a file names by number only. */
const BUILT_IN: Record<number, string> = {
  1: "0",
  2: "0.00",
  3: "#,##0",
  4: "#,##0.00",
  9: "0%",
  10: "0.00%",
  11: "0.00E+00",
  14: "yyyy-mm-dd",
  15: "d-mmm-yy",
  16: "d-mmm",
  17: "mmm-yy",
  18: "h:mm AM/PM",
  19: "h:mm:ss AM/PM",
  20: "h:mm",
  21: "h:mm:ss",
  22: "yyyy-mm-dd h:mm",
  // In a Chinese, Japanese or Korean file.
  27: "yyyy-mm-dd",
  31: "yyyy-mm-dd",
  37: "#,##0;-#,##0",
  38: "#,##0;-#,##0",
  39: "#,##0.00;-#,##0.00",
  40: "#,##0.00;-#,##0.00",
  44: "#,##0.00",
  45: "mm:ss",
  46: "[h]:mm:ss",
  47: "mm:ss",
  48: "0.0E+0",
  57: "yyyy-mm-dd",
  58: "mm-dd",
}

export const builtIn = (id: number): string | undefined => BUILT_IN[id]

const DAY = 86_400_000
const MONTHS = "January February March April May June July August September October November December".split(" ")
const DAYS = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ")

type Part = { literal: string } | { code: string }

/** A format in its parts: what stands there as it is, and what says how to write the number. */
function partsOf(format: string): Part[] {
  const parts: Part[] = []
  const found =
    /"([^"]*)"|\\(.)|_.|\*.|\[(h+|m+|s+)\]|\[\$([^\]-]*)[^\]]*\]|\[[^\]]*\]|(AM\/PM|A\/P|General|y+|m+|d+|h+|s+(?:\.0+)?|E[+-]0+|[#0?][#0?,.]*|\.[0#?]+)|([^])/gi
  for (const [all, quoted, escaped, elapsed, currency, code, other] of format.matchAll(found)) {
    const literal = quoted ?? escaped ?? currency ?? other
    if (elapsed !== undefined) parts.push({ code: all.toLowerCase() })
    else if (code !== undefined) parts.push({ code })
    else if (literal !== undefined) parts.push({ literal })
    else if (all.startsWith("_")) parts.push({ literal: " " })
  }
  return parts
}

/** At most 11 digits, without what comes of counting in twos: 0.1 + 0.2 is 0.3. */
const general = (value: number) => String(Number.isInteger(value) ? value : Number(value.toPrecision(11)))

/** A number of a sheet as its format has it. `from1904`: the days of the file are counted from there. */
export function formatNumber(value: number, format: string | undefined, from1904 = false): string {
  if (!format || /^(general|@)$/i.test(format)) return general(value)
  const sections = format.match(/(?:"[^"]*"|\\.|\[[^\]]*\]|[^;])+|(?<=;)(?=;|$)/g) ?? [format]
  const which = value < 0 && sections.length > 1 ? 1 : value === 0 && sections.length > 2 ? 2 : 0
  const parts = partsOf(sections[which]!)
  if (parts.some((part) => "code" in part && /^\[?[ymdhs]/i.test(part.code))) return formatDate(value, parts, from1904)
  // The section for what is below zero writes the sign itself.
  return formatPlain(which === 1 ? -value : value, parts)
}

function formatPlain(value: number, parts: Part[]): string {
  const percents = parts.filter((part) => "literal" in part && part.literal === "%").length
  const digits = parts.flatMap((part) => ("code" in part && /^[#0?.]/.test(part.code) ? part.code : [])).join("")
  const power = parts.find((part) => "code" in part && /^E[+-]/i.test(part.code))
  const [whole = "", behind = ""] = digits.split(".")
  // Each comma at the end leaves out three digits.
  const thousands = /,*$/.exec(digits)![0].length
  const shown = (Math.abs(value) * 100 ** percents) / 1000 ** thousands
  const places = behind.replaceAll(",", "").length
  const needed = behind.replaceAll(/[^0]/g, "").length
  let text = power ? shown.toExponential(places) : shown.toFixed(Math.min(places, 20))
  let end = ""
  if (power) {
    const [front, exponent] = text.split("e") as [string, string]
    text = front
    end = `E${exponent[0]}${exponent.slice(1).padStart(2, "0")}`
  }
  let [front = "", fraction = ""] = text.split(".")
  while (fraction.length > needed && fraction.endsWith("0")) fraction = fraction.slice(0, -1)
  front = front.padStart(whole.replaceAll(/[^0]/g, "").length, "0")
  if (/[#0?],+[#0?]/.test(whole)) front = front.replaceAll(/\B(?=(\d{3})+$)/g, ",")
  const number = front + (fraction && `.${fraction}`) + end
  let written = false
  const all = parts.map((part) => {
    if ("literal" in part) return part.literal
    if (/^general$/i.test(part.code)) return general(Math.abs(value))
    if (written || !/^[#0?.]/.test(part.code)) return ""
    written = true
    return number
  })
  const isZero = !/[1-9]/.test(number) && digits !== ""
  return `${value < 0 && !isZero ? "-" : ""}${all.join("").trim()}`
}

function formatDate(value: number, parts: Part[], from1904: boolean): string {
  // There was no 29 February 1900, but the files count it.
  const days = from1904 ? value + 1462 : value < 60 ? value + 1 : value
  // To a thousandth of a second: a time is a part of a day that is seldom exact.
  const ms = Math.round(days * DAY)
  const date = new Date(Date.UTC(1899, 11, 30) + ms)
  if (Number.isNaN(date.getTime())) return general(value)
  const codes = parts.map((part) => ("code" in part ? part.code.toLowerCase() : undefined))
  const half = codes.some((code) => code === "am/pm" || code === "a/p")
  /** The next code in that direction: `m` beside hours or seconds is minutes. */
  const beside = (at: number, step: number) => {
    let next = at + step
    while (next >= 0 && next < codes.length && codes[next] === undefined) next += step
    return codes[next] ?? ""
  }
  const two = (number: number, code: string) => String(number).padStart(Math.min(code.length, 2), "0")
  const seconds = Math.floor(Math.round(value * DAY) / 1000)
  return parts
    .map((part, at) => {
      if ("literal" in part) return part.literal
      const code = codes[at]!
      if (code.startsWith("[h")) return two(Math.floor(seconds / 3600), code.slice(1, -1))
      if (code.startsWith("[m")) return two(Math.floor(seconds / 60), code.slice(1, -1))
      if (code.startsWith("[s")) return two(seconds, code.slice(1, -1))
      if (code === "am/pm" || code === "a/p") return date.getUTCHours() < 12 ? "AM" : "PM"
      if (code.startsWith("y")) return String(date.getUTCFullYear()).slice(code.length > 2 ? 0 : 2)
      if (code.startsWith("h")) return two(half ? date.getUTCHours() % 12 || 12 : date.getUTCHours(), code)
      if (code.startsWith("s")) {
        const [, places = ""] = code.split(".")
        const part = String(date.getUTCMilliseconds()).padStart(3, "0").slice(0, places.length)
        return two(date.getUTCSeconds(), code.split(".")[0]!) + (places && `.${part}`)
      }
      if (code.startsWith("d")) {
        const day = DAYS[date.getUTCDay()]!
        return code.length > 3 ? day : code.length === 3 ? day.slice(0, 3) : two(date.getUTCDate(), code)
      }
      if (code.startsWith("m")) {
        if (/^\[?h/.test(beside(at, -1)) || /^\[?s/.test(beside(at, 1))) return two(date.getUTCMinutes(), code)
        const month = MONTHS[date.getUTCMonth()]!
        return code.length > 3 ? month : code.length === 3 ? month.slice(0, 3) : two(date.getUTCMonth() + 1, code)
      }
      return ""
    })
    .join("")
    .trim()
}
