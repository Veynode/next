import { expect, test } from "bun:test"

import { addDays, addMonths, dayByKey, dayOf, onDay, weeksOf } from "./days"

test("a month is six whole weeks, from the day a week begins with", () => {
  const [sunday, monday] = [weeksOf("2026-12-25", 0), weeksOf("2026-12-25", 1)]
  expect([sunday[0]?.[0], sunday[5]?.[6]]).toEqual(["2026-11-29", "2027-01-09"])
  expect([monday[0]?.[0], monday[5]?.[6]]).toEqual(["2026-11-30", "2027-01-10"])
  // It begins with the first itself, and is four weeks long.
  expect(weeksOf("2027-02-10", 1)[0]?.[0]).toBe("2027-02-01")
  expect(weeksOf("2027-02-10", 1).map((week) => week.length)).toEqual([7, 7, 7, 7, 7, 7])
})

test("a shorter month has its last day instead", () => {
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-28")
  expect(addMonths("2028-02-29", -12)).toBe("2027-02-28")
  expect(addMonths("2026-12-31", 2)).toBe("2027-02-28")
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
})

test("keys lead to the ends of the week, and to other months and years", () => {
  const by = (key: string, shiftKey = false) => dayByKey("2026-12-25", { key, shiftKey }, 1)
  expect([by("Home"), by("End")]).toEqual(["2026-12-21", "2026-12-27"])
  expect([by("ArrowDown"), by("PageUp"), by("PageDown", true)]).toEqual(["2027-01-01", "2026-11-25", "2027-12-25"])
  expect(by("Enter")).toBeUndefined()
})

test("another day keeps the time of the clock, also where the clocks change in between", () => {
  const zone = process.env["TZ"]
  process.env["TZ"] = "Australia/Sydney"
  try {
    const late = new Date(2026, 9, 3, 23, 30).getTime()
    expect(dayOf(late)).toBe("2026-10-03")
    const after = onDay(late, "2026-10-05")
    expect([dayOf(after), new Date(after).getHours(), new Date(after).getMinutes()]).toEqual(["2026-10-05", 23, 30])
  } finally {
    if (zone === undefined) delete process.env["TZ"]
    else process.env["TZ"] = zone
  }
})
