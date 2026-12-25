import { expect, test } from "bun:test"

import { timesAt } from "./times"

const at = (month: number, day: number, hour = 0, minute = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute).getTime()
const now = at(12, 25, 15, 40)
// Some engines put a narrow space before AM and PM.
const plain = (text: string) => text.replaceAll("\u202f", " ")

test("writes the clock of a device that counts to 24, and of one that counts to 12", () => {
  const [long, short] = [timesAt(now, false), timesAt(now, true)]
  const hours = [at(12, 25, 0, 5), at(12, 25, 9), at(12, 25, 12), now]
  expect(hours.map(long.clock)).toEqual(["00:05", "09:00", "12:00", "15:40"])
  expect(hours.map(short.clock).map(plain)).toEqual(["12:05 AM", "9:00 AM", "12:00 PM", "3:40 PM"])
  expect([long.hour(hours[0]!), long.hour(now)]).toEqual(["00", "15"])
  expect([short.hour(hours[0]!), short.hour(now)].map(plain)).toEqual(["12 AM", "3 PM"])
})

test("names the day only when it is not today, and the year only when it is another one", () => {
  const times = timesAt(now, false)
  expect([at(12, 25), at(12, 25, 23, 59), at(12, 24, 23, 59), at(12, 26)].map(times.when)).toEqual([
    "00:00",
    "23:59",
    "Dec 24",
    "Dec 26",
  ])
  expect(times.time(at(12, 24, 9))).toBe("Dec 24, 09:00")
  expect(times.time(at(12, 24, 9, 0, 2025))).toBe("Dec 24, 2025, 09:00")
})
