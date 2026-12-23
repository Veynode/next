import { afterEach, expect, test } from "bun:test"
import { createStore } from "jotai"

import { oneOf, orElse, savedAtom } from "./use-saved"

const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
afterEach(() => {
  if (before) Object.defineProperty(globalThis, "localStorage", before)
  else Reflect.deleteProperty(globalThis, "localStorage")
})
function storage(items: Record<string, string>, full = false) {
  const value = {
    getItem: (key: string) => items[key] ?? null,
    setItem: (key: string, text: string) => {
      if (full) throw new Error("QuotaExceededError")
      items[key] = text
    },
  }
  Object.defineProperty(globalThis, "localStorage", { value, configurable: true })
  return items
}

test("a preference is what was saved, unless that is something else", () => {
  storage({ "veynode-sidebar-width": "300", "veynode-sidebar-open": '"yes"', "veynode-theme": "{" })
  const { get } = createStore()
  expect(get(savedAtom("sidebar-width", orElse<number>(200)))).toBe(300)
  expect(get(savedAtom("sidebar-open", orElse<boolean>(true)))).toBe(true)
  expect(get(savedAtom("theme", oneOf(["system", "dark"])))).toBe("system")
})

test("what is chosen is saved, and stays for this page where it cannot be", () => {
  const items = storage({})
  const width = savedAtom("sidebar-width", orElse<number>(200))
  const store = createStore()
  store.set(width, 300)
  expect(items["veynode-sidebar-width"]).toBe("300")
  storage({}, true)
  store.set(width, 400)
  // Nobody shows it for a moment, and then someone does again.
  store.sub(width, () => {})()
  store.sub(width, () => {})
  expect(store.get(width)).toBe(400)
})
