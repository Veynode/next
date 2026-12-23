import { expect, test } from "bun:test"

import { MOBILE_BREAKPOINT } from "./use-mobile"

test("the styles and the scripts change over at the same width", async () => {
  const theme = await Bun.file(new URL("../styles/theme.css", import.meta.url)).text()
  expect(theme).toContain(`--breakpoint-md: ${MOBILE_BREAKPOINT}px;`)
})
