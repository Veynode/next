import { expect, setSystemTime, test } from "bun:test";

import { entriesIn, Marketplace } from "./marketplace";

const about = { id: "notes", name: "Notes", by: "Ann", what: "Notes", website: "https://example.com" };

test("the list can only name packages and addresses, and one bad entry leaves the others", () => {
  const good = { ...about, npm: "@ann/notes-mcp", args: ["--stdio"] };
  const kept = entriesIn({
    apps: [
      good,
      { ...about, npm: "notes; rm -rf ~" },
      { ...about, npm: "--package=evil" },
      { ...about, npm: "https://example.com/evil.tgz" },
      { ...about, npm: "notes", args: ["$(id)"] },
      { ...about, npm: "notes", args: ["a b"] },
      { ...about, command: "sh evil.sh" },
      { ...about, npm: "notes", env: { NODE_OPTIONS: "-r evil" } },
      { ...about, npm: "notes", url: "https://example.com/mcp" },
      { ...about, url: "http://example.com/mcp" },
      { ...about, url: "https://example.com/mcp" },
      "Notes",
    ],
  });
  expect(kept).toEqual([good, { ...about, url: "https://example.com/mcp" }]);
});

test("the list says beside its Apps which of them run on some systems only", () => {
  const url = "https://example.com/mcp";
  const apps = [
    { ...about, url },
    { ...about, id: "ios", url },
    { ...about, id: "later", url },
  ];
  const on = (systems?: unknown) => entriesIn({ apps, systems }).map((one) => one.systems);
  expect(on({ ios: ["mac"], later: ["plan9", "windows"] })).toEqual([undefined, ["mac"], ["windows"]]);
  expect(on()).toEqual([undefined, undefined, undefined]);
  expect(on({ ios: "mac" })).toEqual([undefined, undefined, undefined]);
});

test("while the list cannot be reached, the one from before is there, and its pictures come from beside it only", async () => {
  let isThere = true;
  using at = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      if (!isThere) return new Response(null, { status: 503 });
      if (new URL(request.url).pathname === "/v1/icons/notes.svg")
        return new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } });
      const url = "https://example.com/mcp";
      return Response.json({
        apps: [
          { ...about, url, icon: "icons/notes.svg", picture: "https://elsewhere.example/a.png" },
          { ...about, id: "plain", url },
        ],
      });
    },
  });
  const list = `http://127.0.0.1:${at.port}/v1/apps.json`;
  const market = new Marketplace(list);
  const first = await market.apps();
  expect(first.map(({ id, icon }) => [id, icon])).toEqual([
    ["notes", `data:image/svg+xml;base64,${btoa("<svg/>")}`],
    ["plain", undefined],
  ]);
  expect(await market.picture("notes")).toBeNull();
  isThere = false;
  setSystemTime(Date.now() + 3600_000);
  try {
    expect(await market.apps()).toEqual(first);
  } finally {
    setSystemTime();
  }
  await expect(new Marketplace(list).apps()).rejects.toThrow("The list of Apps could not be read: the answer was 503");
});
