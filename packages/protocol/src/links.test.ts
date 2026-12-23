import { expect, test } from "bun:test";

import { linkedFile, linksIn } from "./links";

test("a link leads to a file without the line it names, and one to the web to none", () => {
  const files: Record<string, string | undefined> = {
    "/tmp/shot.png": "/tmp/shot.png",
    "src/a.ts:42": "src/a.ts",
    "/w/a.ts:42:7": "/w/a.ts",
    "./a.ts#L10-L20": "./a.ts",
    "/w/a%20b%23.ts": "/w/a b#.ts",
    "/w/100%.md": "/w/100%.md",
    "#there": undefined,
    "https://example.com/a.ts": undefined,
    "//example.com/a.ts": undefined,
    "mailto:a@b.c": undefined,
  };
  expect(Object.fromEntries(Object.keys(files).map((href) => [href, linkedFile(href)]))).toEqual(files);
});

test("links are found with spaces and brackets in them, and with a title", () => {
  const text = 'See [a](/w/a.ts), ![b](</w/b c.png>) and [d](/w/(shell)/d.tsx "D"). Not (/w/e.ts).';
  expect(linksIn(text)).toEqual(["/w/a.ts", "/w/b c.png", "/w/(shell)/d.tsx"]);
});
