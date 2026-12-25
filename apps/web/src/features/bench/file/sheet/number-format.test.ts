import { expect, test } from "bun:test"

import { builtIn, formatNumber } from "./number-format"

test.each([
  [1234567.891, "#,##0.00", "1,234,567.89"],
  [-1234.5, '#,##0.00_);[Red]("¥"#,##0.00)', "(¥1,234.50)"],
  [-1234.5, "[$¥-804]#,##0.0", "-¥1,234.5"],
  [0.1234, "0.0%", "12.3%"],
  [0, '0.00;-0.00;"-"', "-"],
  [7, "000", "007"],
  [1.5, "0.0##", "1.5"],
  [1234567, '#,##0,"K"', "1,235K"],
  [12345, "0.00E+00", "1.23E+04"],
  [0.1 + 0.2, undefined, "0.3"],
  [-0.001, "0.00", "0.00"],
])("%p as %p is %p", (value, format, text) => expect(formatNumber(value, format)).toBe(text))

test.each([
  [46381, "yyyy-mm-dd", "2026-12-25"],
  [46381, 'yyyy"年"m"月"d"日"', "2026年12月25日"],
  [46381.5625, "m/d/yy h:mm AM/PM", "12/25/26 1:30 PM"],
  [46381.5625, "hh:mm:ss", "13:30:00"],
  [1.5, "[h]:mm", "36:00"],
  [59, "yyyy-mm-dd", "1900-02-28"],
  [61, "yyyy-mm-dd", "1900-03-01"],
  [46381, "ddd d mmm", "Fri 25 Dec"],
])("the date %p as %p is %p", (value, format, text) => expect(formatNumber(value, format)).toBe(text))

test("a file may count its days from 1904", () => {
  expect(formatNumber(44919, builtIn(14), true)).toBe("2026-12-25")
})
