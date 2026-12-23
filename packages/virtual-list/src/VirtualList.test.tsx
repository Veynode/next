import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { VirtualList } from "./VirtualList";

// How the list scrolls needs a browser's layout: the demo's Check does that (see README).

test("on the server it is an empty list, which the first pass in the browser is too", () => {
  const items = [{ id: 1 }, { id: 2 }];
  const html = renderToString(<VirtualList items={items}>{(item) => <p>{item.id}</p>}</VirtualList>);
  expect(html).toStartWith('<div role="list" style="position:relative;transition:none">');
  expect(html).not.toContain("<p>");
});

test("only items without an id need keyOf", () => {
  const row = (text: string): string => text;
  const given = (
    <VirtualList items={["a"]} keyOf={row}>
      {row}
    </VirtualList>
  );
  // @ts-expect-error a string has no id
  const missing = <VirtualList items={["a"]}>{row}</VirtualList>;
  expect([given.type, missing.type]).toEqual([VirtualList, VirtualList]);
});

test("a component around it can be as general as it is", () => {
  const Around = <T extends { id: string }>({ items }: { items: T[] }) => (
    <VirtualList items={items.map((item) => ({ ...item, open: false }))}>{(item) => item.id}</VirtualList>
  );
  expect(renderToString(<Around items={[{ id: "a" }]} />)).toStartWith("<div");
});
