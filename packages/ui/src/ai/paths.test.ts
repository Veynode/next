import { expect, test } from "bun:test"
import type { Nodes } from "mdast"

import { isFilePath, withoutOpenPath } from "./paths"
import { responseBlocksWithPaths } from "./response-blocks"

test("the paths of files", () => {
  const paths = [
    "src/log.ts:42",
    "packages/chat/src/rows.ts",
    "/Users/x/a.md",
    "~/x/y.json",
    "AGENTS.md",
    "log.ts:12",
    "a.ts:12:3",
    "a.ts#L12",
    "src/a.ts#L12-L20",
    "src/a.ts:12-20",
    "./a.ts",
    "../../b/c.toml",
    ".claude/settings.json",
    ".oxlintrc.json",
    "routes/$id.tsx",
    "app/(group)/[id]/page.tsx",
    "node.log:3",
    "~/Library/Application Support/Claude/settings.json",
    "文档/说明.md",
    "100%/a.ts",
    "bun.lock",
    "lib.rs",
    "src/lib/next.js",
    "main.c",
    "go.mod",
    ".env",
    "Makefile",
    "apps/web/Dockerfile",
    "events.jsonl",
    "$id.tsx",
    "[id].tsx",
    "src/util.h",
    "logs/server.log",
  ]
  expect(paths.filter((path) => !isFilePath(path))).toEqual([])
})

test("what only looks like the path of a file", () => {
  const others = [
    "bun run test",
    "bun test src/a.ts",
    "/bin/cat src/a.ts",
    "cat README.md",
    "node.js",
    "Next.js",
    "vercel/next.js",
    "e.g.",
    "1.2.3",
    "v1.2.3",
    "1/2.5",
    "example.com",
    "example.com/a.html",
    "127.0.0.1/a.html",
    "localhost:3000",
    "https://example.com/a.ts",
    "file:///a.ts",
    "foo.bar()",
    "object.property",
    "console.log",
    "res.json",
    "process.env",
    "src/*.ts",
    "src/{a,b}.ts",
    "/\\.tsx?$/",
    "/a.b/",
    "src",
    "src/agent",
    "src/agent/",
    "~/.claude",
    "/Applications/Veynode.app",
    "release/1.x",
    "@veynode/ui",
    "@veynode/ui/styles.css",
    "node:fs/promises.js",
    "HEAD:src/a.ts",
    "--config=a/b.json",
    "-c/b.json",
    "$HOME/a.json",
    ".../rows.ts",
    "//a.ts",
    ".ts",
    "a.ts, b.ts",
    "and/or",
    "",
    "application/vnd.rar",
    "net/http.Client",
    "chat/completions.create",
    "gopkg.in/yaml.v3",
    "deno.land/std/path/mod.ts",
    "localhost/a.html",
    "/robots.txt",
    "/api/users.json",
    ".d.ts",
    ".lazy.tsx",
    "lodash.js",
    "esm.sh",
    "Bun.sql",
    "Profile",
  ]
  expect(others.filter(isFilePath)).toEqual([])
})

/** The links of an answer: their address and their text. */
function linksIn(markdown: string): string[][] {
  const within = (node: Nodes): string[][] => {
    if (node.type === "link")
      return [[node.url, ...node.children.map((child) => ("value" in child ? child.value : ""))]]
    return "children" in node ? node.children.flatMap(within) : []
  }
  return responseBlocksWithPaths(markdown).flatMap((node) => (node.type === "math" ? [] : within(node)))
}

test("a path in code is a link, wherever it stands, and its address gives it back", () => {
  const links = linksIn(
    "# `a.ts`\n\nIn `/Users/x/My Notes/50%.md:4` or `bun run a`.\n\n- `b/c.ts`\n\n| d |\n| --- |\n| `e.md` |",
  )
  expect(links.map(([, text]) => text)).toEqual(["a.ts", "/Users/x/My Notes/50%.md:4", "b/c.ts", "e.md"])
  expect(links.map(([address]) => decodeURIComponent(address!))).toEqual(links.map(([, text]) => text!))
  // With a colon it would be the address of a protocol, and is taken away.
  expect(links[1]![0]).not.toMatch(/[ :]/)
})

test("code in a link stays code", () => {
  expect(linksIn("[`a.ts`](https://example.com)")).toEqual([["https://example.com", "a.ts"]])
  expect(linksIn('See <a href="https://example.com">the `a.ts`</a> and `b.ts`.')).toEqual([["b.ts", "b.ts"]])
})

test("code that may be a path waits until it is closed, with what is open around it", () => {
  const waits = {
    "See `a.ts` and `log.c": "See `a.ts` and ",
    "Files:\n- `src/a": "Files:\n",
    "See **[`src/a": "See ",
    "In `/Users/x/My No": "In ",
  }
  expect(Object.keys(waits).map(withoutOpenPath)).toEqual(Object.values(waits))
  const others = ["See `a.ts` and `log.css`", "A `b` and `bun ru", "```ts\nconst a = 1\n\nopen(`src/a.ts"]
  expect(others.map(withoutOpenPath)).toEqual(others)
})
