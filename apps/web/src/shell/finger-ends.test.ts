import { afterEach, expect, test } from "bun:test"

import { fingerEnds } from "./finger-ends"

const page = globalThis as { document?: unknown }
const before = page.document
afterEach(() => {
  page.document = before
})

function setup() {
  page.document = new EventTarget()
  const surface = Object.assign(new EventTarget(), { contains: (one: unknown) => one === surface })
  const left: [number, boolean][] = []
  const ends = fingerEnds([surface as unknown as HTMLElement], (id, cancelled) => left.push([id, cancelled]))
  const tell = (on: unknown, type: string, about: object) =>
    (on as EventTarget).dispatchEvent(Object.assign(new Event(type), about))
  surface.addEventListener("pointerdown", (e) => ends.down(e as PointerEvent))
  const down = (pointerId: number, isPrimary: boolean) =>
    tell(surface, "pointerdown", { pointerId, isPrimary, pointerType: "touch" })
  return { surface, left, ends, down, tell }
}

test("tells once that a finger has left, however often the browser says so", () => {
  const { surface, left, ends, down, tell } = setup()
  down(1, true)
  tell(document, "pointerup", { pointerId: 1 })
  tell(surface, "touchend", { touches: [] })
  tell(surface, "lostpointercapture", { pointerId: 1 })
  expect(left).toEqual([[1, false]])

  down(2, true)
  ends.end()
  tell(document, "pointerup", { pointerId: 2 })
  expect(left).toHaveLength(1)
})

test("a finger whose leaving no pointer event tells is gone with the last touch, or once a new first one comes", () => {
  const { surface, left, down, tell } = setup()
  down(1, true)
  down(2, false)
  tell(surface, "touchend", { touches: [{ target: surface }] })
  expect(left).toEqual([])
  tell(surface, "touchend", { touches: [] })
  expect(left).toEqual([
    [1, false],
    [2, false],
  ])

  down(3, true)
  down(4, true)
  expect(left.slice(2)).toEqual([[3, true]])
})
