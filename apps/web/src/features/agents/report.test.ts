import { expect, test } from "bun:test"

import { REPORTS_TO, reportMail } from "./report"

const bodyOf = (mail: string) => new URL(mail).searchParams.get("body")

test("a report is a mail with what the person wrote, the agent and its answer", () => {
  const mail = reportMail({ agent: "Codex", why: "Rude & wrong", answer: "50% + 1\nno" })
  expect(mail).toStartWith(`mailto:${REPORTS_TO}?`)
  expect(bodyOf(mail)).toBe("Rude & wrong\r\n\r\nAgent: Codex\r\n\r\nIts answer:\r\n50% + 1\r\nno")
})

test("of a long answer the mail has as much as Windows passes on, and no half letters", () => {
  const mail = reportMail({ agent: "Codex", why: "Look", answer: "你好🙂".repeat(900) })
  expect(mail.length).toBeLessThanOrEqual(1900)
  expect(mail.length).toBeGreaterThan(1850)
  expect(bodyOf(mail)).toEndWith("…")
  expect(bodyOf(mail)).not.toContain("�")
})

test("a long reason leaves the answer out, and is cut itself", () => {
  const mail = reportMail({ agent: "Codex", why: "why ".repeat(900), answer: "no" })
  expect(mail.length).toBeLessThanOrEqual(1900)
  expect(bodyOf(mail)).toContain("Agent: Codex")
})
