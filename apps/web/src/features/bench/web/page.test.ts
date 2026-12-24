import { WEB, type WebShow } from "@veynode/protocol"
import { expect, test } from "bun:test"

import type { NodeStore } from "../../../data/node"
import { WebStore } from "../../../data/web"
import { footOf } from "./in-page"
import { LivePage, type Shape } from "./page"

const PHONE: Shape = { width: 390, height: 700, foot: 34, scale: 2, mobile: true, fits: true, dark: false }

/** A page in a browser that answers at once. `covers`: it is made to be drawn to the foot of the screen. */
async function open(covers: boolean) {
  const shows: number[] = []
  const forms: string[] = []
  const insets: number[] = []
  const answers: Record<string, (params: never) => unknown> = {
    "Page.getFrameTree": () => ({ frameTree: { frame: { id: "main", url: "https://a.test/", loaderId: "1" } } }),
    "Page.getNavigationHistory": () => ({ currentIndex: 0, entries: [] }),
    "Runtime.evaluate": ({ expression }: { expression: string }) => ({
      result: { value: expression.includes(footOf.toString()) ? { covers, ground: "rgb(1 2 3)" } : "" },
    }),
    "Veynode.show": ({ height, form }: WebShow) => void (shows.push(height), forms.push(form)),
    "Emulation.setSafeAreaInsetsOverride": ({ insets: { bottom } }: { insets: { bottom: number } }) =>
      void insets.push(bottom),
  }
  const web = new WebStore(
    async () => ({ engine: "Brave" }) as never,
    (channel, payload) => {
      const { id, method, params } = JSON.parse(new TextDecoder().decode(payload.subarray(1)))
      const result = answers[method]?.(params as never) ?? {}
      web.hear(channel, new Uint8Array([WEB.text, ...new TextEncoder().encode(JSON.stringify({ id, result }))]))
    },
  )
  const node = { web, request: async () => ({}) } as unknown as NodeStore
  const page = new LivePage(node, "session", { id: "tab", url: "https://a.test/" })
  page.shape(PHONE, "video")
  await page.open()
  return { page, shows, forms, insets }
}
/** All answers are there after this turn. */
const answered = () => new Promise((done) => setImmediate(done))

test("a page that is made for it is drawn to the foot of the screen, and what changes there starts no other video", async () => {
  const { page, shows, insets } = await open(true)
  expect(shows).toEqual([734])
  expect(insets).toEqual([34])
  page.shape({ ...PHONE, height: 650, foot: 84 }, "video")
  expect(insets).toEqual([34, 84])
  expect(shows).toEqual([734])
  // It was not shown meanwhile, so there is no video that would go on.
  page.hide()
  page.shape({ ...PHONE, height: 650, foot: 84 }, "video")
  await answered()
  page.close()
  expect(shows).toEqual([734, 734])
})

test("any other page ends above what the phone has there", async () => {
  const { page, shows, insets } = await open(false)
  page.close()
  expect(shows).toEqual([700])
  expect(insets).toEqual([0])
})

test("a video that breaks off again at once gives way to pictures, but not one that did so while nobody saw it", async () => {
  const { page, forms } = await open(false)
  page.hide()
  page.showAgain()
  page.shape(PHONE, "video")
  await answered()
  page.showAgain()
  await answered()
  expect(forms).toEqual(["video", "video", "video"])
  page.showAgain()
  await answered()
  page.close()
  expect(forms.at(-1)).toBe("pictures")
})
