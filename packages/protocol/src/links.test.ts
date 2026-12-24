import { expect, test } from "bun:test";

import { type FileLink, fileLink, filesIn, linkedFile, linkedPicture, linksIn } from "./links";

test("a link leads to a file without the line it names, and one to the web to none", () => {
  const files: Record<string, string | undefined> = {
    "/tmp/shot.png": "/tmp/shot.png",
    "src/a.ts:42": "src/a.ts",
    "/w/a.ts:42:7": "/w/a.ts",
    "./a.ts#L10-L20": "./a.ts",
    "/w/a%20b%23.ts": "/w/a b#.ts",
    "/w/100%.md": "/w/100%.md",
    "/w/C#/a.cs": "/w/C#/a.cs",
    "#there": undefined,
    "https://example.com/a.ts": undefined,
    "//example.com/a.ts": undefined,
    "mailto:a@b.c": undefined,
  };
  expect(Object.fromEntries(Object.keys(files).map((href) => [href, linkedFile(href)]))).toEqual(files);
});

test("a link says which file and which lines are to be shown", () => {
  const links: Record<string, FileLink | undefined> = {
    "src/a.ts": { path: "src/a.ts" },
    "a.ts:12": { path: "a.ts", lines: [12, 12] },
    "a.ts%3A12": { path: "a.ts", lines: [12, 12] },
    "/w/a.ts:12:3": { path: "/w/a.ts", lines: [12, 12] },
    "a.ts:12-20": { path: "a.ts", lines: [12, 20] },
    "a.ts#L12": { path: "a.ts", lines: [12, 12] },
    "a.ts#L20-L12": { path: "a.ts", lines: [12, 20] },
    "a.ts?raw#L12C3-L20C1": { path: "a.ts", lines: [12, 20] },
    "a.ts:0": { path: "a.ts" },
    "a.md#how-to": { path: "a.md" },
    "/w/a%20b%23L1.ts:3": { path: "/w/a b#L1.ts", lines: [3, 3] },
    "/w/100%.md:3": { path: "/w/100%.md", lines: [3, 3] },
    "文档/%E8%AF%B4.md#L3": { path: "文档/说.md", lines: [3, 3] },
    "/w/C#/a.cs#L3": { path: "/w/C#/a.cs", lines: [3, 3] },
    "#L12": undefined,
  };
  expect(Object.fromEntries(Object.keys(links).map((address) => [address, fileLink(address)]))).toEqual(links);
});

test("a picture is a file here that a page may draw", () => {
  expect(["/tmp/a.PNG", "b%20c.jpg"].map(linkedPicture)).toEqual(["/tmp/a.PNG", "b c.jpg"]);
  expect(["https://example.com/a.png", "//example.com/a.png", "/tmp/a.mp4", "/tmp/a.svg"].map(linkedPicture)).toEqual(
    Array(4).fill(undefined),
  );
});

test("links are found with spaces and brackets in them, and with a title", () => {
  const text = 'See [a](/w/a.ts), ![b](</w/b c.png>) and [d](/w/(shell)/d.tsx "D"). Not (/w/e.ts).';
  expect(linksIn(text)).toEqual(["/w/a.ts", "/w/b c.png", "/w/(shell)/d.tsx"]);
});

test("the files that a text names are its links and what is called like a file in backticks, not in a block of code", () => {
  const text =
    "[a](/w/a.ts:3), [b](file:///w/b.ts), `/w/c 50%.ts:4` and `~/w/Makefile`.\n\n```sh\ncat `/w/d.ts`\n```\n\n" +
    "Not `~/.ssh/id_rsa`, [e](https://example.com/e.ts) or `` /w/f.ts ``.\n\n~~~\n`/w/g.ts`";
  expect(filesIn(text)).toEqual(["/w/a.ts", "/w/b.ts", "/w/c 50%.ts", "~/w/Makefile"]);
});
