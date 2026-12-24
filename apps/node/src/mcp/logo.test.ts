import { expect, test } from "bun:test";
import { iconOf, logoOf } from "./logo";

const PNG = { "content-type": "image/png" };
const page = (head: string) => new Response(`<html><head>${head}</head></html>`);

/** A web with these pages only. */
function web(pages: Record<string, () => Response>) {
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    return pages[url]?.() ?? new Response("Not found", { status: 404 });
  };
  return { asked, get };
}

test("a service's logo is the largest icon its site has for a home screen", async () => {
  const { get } = web({
    "https://example.com/": () =>
      page(`<link rel="shortcut icon" href="/tab.ico"><link rel="apple-touch-icon" sizes="57x57" href="/57.png">
        <link rel="apple-touch-icon" sizes="180x180" href="https://cdn.example/180.png"><link rel="mask-icon" href="/m.svg">`),
    "https://cdn.example/180.png": () => new Response("large", { headers: PNG }),
    "https://example.com/57.png": () => new Response("small", { headers: PNG }),
  });
  expect(await logoOf("https://mcp.example.com/mcp", get)).toBe(`data:image/png;base64,${btoa("large")}`);
});

test("an icon that is not there, or is none, leads to the next one", async () => {
  const { get } = web({
    "https://example.com/": () =>
      page(`<link rel="apple-touch-icon" href="/gone.png"><link rel="icon" href="http://example.com/open.png">
        <link rel="icon" sizes="32x32" href="/page.png">`),
    "https://example.com/page.png": () => page(""),
    "https://example.com/favicon.ico": () => new Response("tab", { headers: { "content-type": "image/x-icon" } }),
  });
  expect(await logoOf("https://example.com/mcp", get)).toBe(`data:image/x-icon;base64,${btoa("tab")}`);
});

test("only a service with a name on the web is asked", async () => {
  const { asked, get } = web({});
  for (const address of ["http://example.com/mcp", "https://localhost:80/mcp", "https://10.0.0.1/", "https://[::1]/"])
    expect(await logoOf(address, get)).toBeNull();
  expect(asked).toEqual([]);
  // Whoever has a page at someone else's is not that one.
  await logoOf("https://mine.workers.dev/mcp", get);
  await logoOf("https://api.dev/mcp", get);
  expect(asked.filter((url) => !url.endsWith(".ico"))).toEqual(["https://mine.workers.dev/", "https://api.dev/"]);
});

test("a server's own icon comes with its name, and never leads to an address", async () => {
  const drawing = "<svg xmlns='http://www.w3.org/2000/svg'/>";
  const light = `data:image/svg+xml,${encodeURIComponent(drawing)}`;
  const icons = [
    { src: "https://example.com/icon.png" },
    { src: `data:image/png;base64,${btoa("dark")}`, theme: "dark" },
    { src: "data:text/html,page" },
    { src: light },
  ];
  expect(await iconOf(icons)).toBe(`data:image/svg+xml;base64,${btoa(drawing)}`);
  expect(await iconOf(icons.slice(0, 2))).toBe(`data:image/png;base64,${btoa("dark")}`);
  expect(await iconOf(icons.slice(0, 1))).toBeNull();
  expect(await iconOf()).toBeNull();
});
