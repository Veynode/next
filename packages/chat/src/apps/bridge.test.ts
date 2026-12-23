import { expect, test } from "bun:test"

import { AppBridge, type AppHandlers, type ChatApp } from "./bridge"

const app: ChatApp = {
  id: "a",
  title: "A",
  server: "s",
  input: { discount: 20 },
  result: { content: [{ type: "text", text: "ok" }] },
}

function setup(over: Partial<AppHandlers> = {}, of: ChatApp = app) {
  const posted: Record<string, unknown>[] = []
  const did: unknown[] = []
  const bridge = new AppBridge(
    of,
    {
      onCall: async (tool, args) => (did.push([tool, args]), { content: [] }),
      onRead: async (uri) => ({ contents: [{ uri }] }),
      onNote: (text) => did.push(text),
      onMessage: (text) => did.push(text),
      onLink: (url) => did.push(url),
      ...over,
    },
    (m) => posted.push(m),
    () => ({ displayMode: "fullscreen" }),
  )
  const request = async (method: string, params = {}) => {
    await bridge.receive({ jsonrpc: "2.0", id: 1, method, params })
    return posted.at(-1)
  }
  const notify = (method: string, params = {}) => bridge.receive({ jsonrpc: "2.0", method, params })
  const start = async () => {
    await request("ui/initialize")
    await notify("ui/notifications/initialized")
  }
  const said = () => posted.map((m) => m.method ?? "reply")
  return { bridge, posted, did, request, notify, start, said }
}

test("says nothing before the App is initialized, then input before result", async () => {
  const { bridge, posted, start, notify, said } = setup()
  bridge.contextChanged({ theme: "light" })
  expect(posted).toEqual([])
  await start()
  await notify("ui/notifications/initialized")
  expect(said()).toEqual(["reply", "ui/notifications/tool-input", "ui/notifications/tool-result"])
})

test("an App is told which call it is of", async () => {
  const { request } = setup({}, { ...app, call: { id: "t", tool: "preview" } })
  expect((await request("ui/initialize"))?.result).toMatchObject({
    hostContext: { displayMode: "fullscreen", toolInfo: { id: "t", tool: { name: "preview", title: "A" } } },
  })
})

test("a result that comes later is told once, and again to an App that was loaded again", async () => {
  const { bridge, posted, start, said } = setup({}, { ...app, result: undefined })
  await start()
  expect(said()).toEqual(["reply", "ui/notifications/tool-input"])
  bridge.update(app)
  bridge.update({ ...app })
  expect(said().slice(2)).toEqual(["ui/notifications/tool-result"])
  posted.length = 0
  bridge.restart()
  bridge.contextChanged({ theme: "light" })
  expect(posted).toEqual([])
  await start()
  expect(said()).toEqual(["reply", "ui/notifications/tool-input", "ui/notifications/tool-result"])
  bridge.update({ ...app, result: null })
  expect(said()).toHaveLength(3)
})

test("an App can be looked at once it has shaken hands, each time it starts", async () => {
  const { bridge, did, request, notify, start } = setup({ onReady: () => did.push("ready") })
  await request("ui/initialize")
  expect(did).toEqual([])
  await notify("ui/notifications/initialized")
  await notify("ui/notifications/initialized")
  expect(did).toEqual(["ready"])
  bridge.restart()
  await start()
  expect(did).toEqual(["ready", "ready"])
})

test("a call that was stopped is told as that", async () => {
  const { start, said } = setup({}, { ...app, result: null })
  await start()
  expect(said().at(-1)).toBe("ui/notifications/tool-cancelled")
})

test("why a call is refused gets to the App", async () => {
  const { did, request } = setup({
    onCall: async (tool) => {
      if (tool === "no") throw new Error("The person did not allow this")
      return { content: [], structuredContent: { tool } }
    },
  })
  expect(await request("tools/call", { name: "yes" })).toMatchObject({ result: { structuredContent: { tool: "yes" } } })
  expect(await request("tools/call", { name: "no" })).toMatchObject({
    error: { message: "The person did not allow this" },
  })
  expect(await request("tools/call", {})).toMatchObject({ error: { code: -32602 } })
  expect(did).toEqual([])
})

test("what the agent should know, with its data, and nothing when it is empty", async () => {
  const { did, request } = setup()
  await request("ui/update-model-context", {
    content: [{ type: "text", text: "20%" }, { type: "image" }],
    structuredContent: { discount: 20 },
  })
  await request("ui/update-model-context", { content: [] })
  expect(did).toEqual(['20%\n{"discount":20}', null])
})

test("only web addresses are opened, and only words are said", async () => {
  const { did, request } = setup()
  expect(await request("ui/open-link", { url: "https://example.com/a" })).toMatchObject({ result: {} })
  for (const url of ["javascript:alert(1)", "file:///etc/passwd", "nothing", 7])
    expect(await request("ui/open-link", { url })).toMatchObject({ error: { code: -32602 } })
  await request("ui/message", { role: "user", content: [{ type: "text", text: " Go on " }] })
  expect(await request("ui/message", { role: "user", content: [{ type: "image" }] })).toMatchObject({
    result: { isError: true },
  })
  expect(did).toEqual(["https://example.com/a", "Go on"])
})

test("an App says how high it is, and gets more room only where there is some", async () => {
  let more = false
  const { did, request, notify } = setup({ onSize: (height) => did.push(height), onExpand: () => more })
  const { did: elsewhere, request: ask } = setup()
  await notify("ui/notifications/size-changed", { width: 300, height: 900 })
  await notify("ui/notifications/size-changed", { width: 300 })
  expect(did).toEqual([900])
  const modes = async (mode: string) => (await request("ui/request-display-mode", { mode }))?.result
  more = true
  expect(await modes("fullscreen")).toEqual({ mode: "fullscreen" })
  expect((await ask("ui/request-display-mode", { mode: "pip" }))?.result).toEqual({ mode: "fullscreen" })
  expect(elsewhere).toEqual([])
})

test("an App can put its things away before it goes", async () => {
  const { bridge, posted, start } = setup()
  await bridge.teardown()
  await start()
  const gone = bridge.teardown()
  expect(posted.at(-1)).toMatchObject({ method: "ui/resource-teardown" })
  await bridge.receive({ jsonrpc: "2.0", id: posted.at(-1)!.id, result: {} })
  await gone
})

test("unknown methods and junk", async () => {
  const { bridge, posted, request } = setup()
  await bridge.receive("hi")
  await bridge.receive({ method: "ping", id: 1 })
  expect(posted).toEqual([])
  expect(await request("sampling/createMessage")).toMatchObject({ error: { code: -32601 } })
})

test("only an App that is told of the agent's changes gets their texts", async () => {
  const edits = [{ oldText: null, newText: "a" }]
  const told = setup({ onEdits: async (path) => (path === "a.ts" ? edits : []) })
  expect(await told.request("veynode/edits", { path: "a.ts" })).toMatchObject({ result: { edits } })
  expect(await setup().request("veynode/edits", { path: "a.ts" })).toMatchObject({ error: { code: -32601 } })
})

test("only an App that may gives files to the chat, or lines of them, and nothing else counts", async () => {
  const given: unknown[] = []
  const lines = { path: "/work/a.ts", text: "-a\n+b", lines: [3, 4], diff: true }
  const files = [{ path: "/work/b.ts" }, lines, { text: "a" }, { ...lines, lines: ["3"], diff: "yes", more: 1 }]
  const { request } = setup({ onFiles: (files) => given.push(...files) })
  expect(await request("veynode/add-files", { files })).toMatchObject({ result: {} })
  expect(given).toEqual([{ path: "/work/b.ts" }, lines, { path: "/work/a.ts", text: "-a\n+b" }])
  expect(await request("veynode/add-files", { files: "a.ts" })).toMatchObject({ error: { code: -32602 } })
  expect(await setup().request("veynode/add-files", { files })).toMatchObject({ error: { code: -32601 } })
})

test("an App says whether a field in it has the focus, and nothing but yes or no counts", async () => {
  const said: boolean[] = []
  const { notify } = setup({ onTyping: (typing) => said.push(typing) })
  for (const typing of [true, "false", undefined, false]) await notify("veynode/notifications/typing", { typing })
  expect(said).toEqual([true, false])
})

test("what changes while the App shakes hands is told once it listens", async () => {
  const { bridge, posted, request, notify } = setup()
  await request("ui/initialize")
  bridge.contextChanged({ theme: "dark" })
  await notify("ui/notifications/initialized")
  expect(posted.at(-1)).toMatchObject({ method: "ui/notifications/host-context-changed", params: { theme: "dark" } })
})
