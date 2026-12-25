import { WEB, type WebShow } from "@veynode/protocol"
import { afterEach, beforeEach, expect, jest, test } from "bun:test"

import type { NodeStore } from "../../../data/node"
import { WebStore } from "../../../data/web"
import { footOf } from "./in-page"
import { keptOf, LivePage, type Shape } from "./page"

beforeEach(() => void jest.useFakeTimers())
afterEach(() => void jest.useRealTimers())

const PHONE: Shape = { width: 390, height: 700, foot: 34, scale: 2, mobile: true, fits: true, dark: false }

/** A page in a browser that answers at once. `stands`: something in it keeps standing at its foot. */
async function open(
  stands: boolean,
  shape: Shape = PHONE,
  stood?: { width: number; height: number; isPhone: boolean },
) {
  const foot = { stands, ground: "rgb(1 2 3)", page: "1" }
  let channel = 0
  const shows: number[] = []
  const forms: string[] = []
  const reloads: string[] = []
  const standing = { isLive: false, isWritten: false }
  const insets: number[] = []
  /** How long each answer about the time had to wait there. */
  const waits = [300, 40, 200]
  const answers: Record<string, (params: never) => unknown> = {
    "Page.getFrameTree": () => ({ frameTree: { frame: { id: "main", url: "https://a.test/", loaderId: "1" } } }),
    "Page.getNavigationHistory": () => ({ currentIndex: 0, entries: [] }),
    "Runtime.evaluate": ({ expression }: { expression: string }) => ({
      result: {
        value: expression.includes(footOf.toString())
          ? foot
          : expression.includes("isPhone")
            ? stood
            : expression === "Date.now()"
              ? performance.timeOrigin + performance.now() + 5_000 + (waits.shift() ?? 0)
              : expression.includes("isWritten")
                ? standing
                : "",
      },
    }),
    "Page.reload": () => void reloads.push("one"),
    "Veynode.show": ({ height, form }: WebShow) => void (shows.push(height), forms.push(form)),
    "Emulation.setSafeAreaInsetsOverride": ({ insets: { bottom } }: { insets: { bottom: number } }) =>
      void insets.push(bottom),
  }
  const web = new WebStore(
    async () => ({ engine: "Brave" }) as never,
    (to, payload) => {
      channel = to
      const { id, method, params } = JSON.parse(new TextDecoder().decode(payload.subarray(1)))
      const result = answers[method]?.(params as never) ?? {}
      web.hear(to, new Uint8Array([WEB.text, ...new TextEncoder().encode(JSON.stringify({ id, result }))]))
    },
  )
  const node = { web, request: async () => ({}) } as unknown as NodeStore
  const page = new LivePage(node, "session", { id: "tab", url: "https://a.test/" })
  void page.shape(shape, "video")
  await page.open()
  /** Another picture came, and what it has at its foot was read. */
  const comes = async (now: Partial<typeof foot>) => {
    Object.assign(foot, now)
    web.hear(channel, new Uint8Array([WEB.picture]))
    jest.advanceTimersByTime(1_000)
    await answered()
  }
  return { page, shows, forms, insets, comes, reloads, standing }
}
/** All answers are there after this turn. */
const answered = () => new Promise((done) => setImmediate(done))

test("a page that stood as on a computer stays so until the person has said how they want it", async () => {
  const isOpen = { ...PHONE, isOpen: true }
  const { page, shows } = await open(false, isOpen, { width: 1280, height: 800, isPhone: false })
  expect(page.view().stood).toEqual({ width: 1280, height: 800 })
  await page.shape({ ...isOpen, height: 600 }, "video")
  expect(shows).toEqual([])
  await page.shape(PHONE, "video")
  expect(shows).toEqual([734])

  const again = await open(false, isOpen, { width: 390, height: 734, isPhone: true })
  expect(again.page.view().stood).toBeUndefined()
  expect(again.shows).toEqual([734])
})

test("one that is to fit the phone is loaded anew once, unless something is written in it", async () => {
  const isOpen = { ...PHONE, isOpen: true }
  for (const isWritten of [false, true]) {
    const { page, reloads, standing } = await open(false, isOpen, { width: 1280, height: 800, isPhone: false })
    standing.isWritten = isWritten
    page.refit()
    await page.shape(PHONE, "video")
    await page.shape({ ...PHONE, height: 600 }, "video")
    expect(reloads).toHaveLength(isWritten ? 0 : 1)
    page.close()
  }
})

test("a page is drawn to the foot of the screen, and what changes there starts no other video", async () => {
  const { page, shows, insets } = await open(false)
  expect(shows).toEqual([734])
  expect(insets).toEqual([34])
  void page.shape({ ...PHONE, height: 650, foot: 84 }, "video")
  expect(insets).toEqual([34, 84])
  expect(shows).toEqual([734])
  // It was not shown meanwhile, so there is no video that would go on.
  page.hide()
  void page.shape({ ...PHONE, height: 650, foot: 84 }, "video")
  await answered()
  page.close()
  expect(shows).toEqual([734, 734])
})

test("one with something that stands there ends above it, and goes on to there when that is gone", async () => {
  const { page, shows, insets, comes } = await open(true)
  expect(shows).toEqual([700])
  expect(insets).toEqual([0])
  await comes({ stands: false })
  page.close()
  expect(shows).toEqual([700, 734])
  expect(insets).toEqual([0, 34])
})

test("what comes and goes at its foot does not move the page for ever, but another page begins anew", async () => {
  const { page, shows, comes } = await open(false)
  for (let times = 0; times < 5; times++) {
    await comes({ stands: true })
    await comes({ stands: false })
  }
  expect(shows).toEqual([734, 700, 734, 700, 734, 700])
  await comes({ page: "2" })
  page.close()
  expect(shows.at(-1)).toBe(734)
})

test("a video that breaks off again at once gives way to pictures, but not one that did so while nobody saw it", async () => {
  const { page, forms } = await open(false)
  page.hide()
  page.showAgain()
  void page.shape(PHONE, "video")
  await answered()
  page.showAgain()
  await answered()
  expect(forms).toEqual(["video", "video", "video"])
  page.showAgain()
  await answered()
  page.close()
  expect(forms.at(-1)).toBe("pictures")
})

test("a page is loaded anew after a change, but not over the person's words, and never sends a form again", async () => {
  const asked: string[] = []
  const now = { isLive: false, isWritten: false, transitionType: "typed" }
  const answers: Record<string, () => unknown> = {
    "Page.getFrameTree": () => ({
      frameTree: { frame: { id: "main", url: "http://localhost:3000/#a", loaderId: "1" } },
    }),
    "Page.getNavigationHistory": () => ({ currentIndex: 0, entries: [{ id: 1, url: "", title: "", ...now }] }),
    "Runtime.evaluate": () => ({ result: { value: now } }),
  }
  const web = new WebStore(
    async () => ({ engine: "Brave" }) as never,
    (to, payload) => {
      const { id, method, params } = JSON.parse(new TextDecoder().decode(payload.subarray(1)))
      if (/^Page\.(reload|navigate)$/.test(method)) asked.push(`${method} ${params.url ?? ""}`.trim())
      const result = answers[method]?.() ?? {}
      web.hear(to, new Uint8Array([WEB.text, ...new TextEncoder().encode(JSON.stringify({ id, result }))]))
    },
  )
  const node = { web, request: async () => ({}) } as unknown as NodeStore
  const page = new LivePage(node, "session", { id: "tab", url: "http://localhost:3000/#a" })
  await page.open()
  expect(await page.renew()).toBe("renewed")
  now.isWritten = true
  expect(await page.renew()).toBe("asks")
  expect(asked).toEqual(["Page.reload"])
  expect(await page.renew(true)).toBe("renewed")
  now.isLive = true
  expect(await page.renew()).toBe("kept")
  Object.assign(now, { isLive: false, isWritten: false, transitionType: "form_submit" })
  expect(await page.renew()).toBe("asks")
  expect(await page.renew(true)).toBe("renewed")
  page.close()
  expect(asked).toEqual(["Page.reload", "Page.reload", "Page.navigate http://localhost:3000/"])
})

test("an address that is too long for a tab is kept as one that still leads to its page", () => {
  const [page, long] = ["https://play.test/a", "x".repeat(4000)]
  expect(keptOf(`${page}?b=1#c`)).toBe(`${page}?b=1#c`)
  expect(keptOf(`${page}?b=1#${long}`)).toBe(`${page}?b=1`)
  expect(keptOf(`${page}?b=${long}#c`)).toBe(page)
  expect(keptOf(`data:text/html,${long}`)).toBeUndefined()
})

test("what is said of an address that failed is not said of the next one while that loads", async () => {
  let answer: (result: object) => void = () => {}
  const web = new WebStore(
    async () => ({ engine: "Brave" }) as never,
    (to, payload) => {
      const { id, method } = JSON.parse(new TextDecoder().decode(payload.subarray(1)))
      const say = (result: object) =>
        web.hear(to, new Uint8Array([WEB.text, ...new TextEncoder().encode(JSON.stringify({ id, result }))]))
      if (method === "Page.navigate") answer = say
      else if (method === "Page.getFrameTree") say({ frameTree: { frame: { id: "main", url: "", loaderId: "1" } } })
      else say({ result: {}, currentIndex: 0, entries: [] })
    },
  )
  const page = new LivePage({ web, request: async () => ({}) } as never, "session", { id: "tab", url: "" })
  await page.open()
  const seen = () => ({ problem: page.view().problem, isLeaving: page.view().isLeaving })
  const refused = "net::ERR_CONNECTION_REFUSED"
  page.go("localhost:3000")
  answer({ errorText: refused })
  await answered()
  // Tried again by itself: the words stay.
  page.reload()
  expect(seen()).toEqual({ problem: refused, isLeaving: false })
  page.go("localhost:5173")
  expect(seen()).toEqual({ problem: refused, isLeaving: true })
  answer({ errorText: refused })
  await answered()
  page.close()
  expect(seen()).toEqual({ problem: refused, isLeaving: false })
})

test("a swipe has the time it was made at, by the clock of its computer and the quickest answer", async () => {
  const { page } = await open(false)
  const at = performance.now()
  const { timestamp = 0 } = page.timeOf(at)
  const ahead = timestamp * 1000 - performance.timeOrigin - at
  expect(ahead).toBeGreaterThanOrEqual(5_039)
  expect(ahead).toBeLessThan(5_200)
})
