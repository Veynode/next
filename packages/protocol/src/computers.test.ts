import { expect, test } from "bun:test";

import { distinctNames } from "./computers";

test("each computer that shares its name has more in it, on every page the same", () => {
  const all = [
    { id: undefined, name: "Mac" },
    { id: "1abcdef", name: "mac" },
    { id: "2abcdef", name: "Mini" },
    { id: "3abcdef", name: "Mini" },
    { id: "4abcdef", name: "Studio" },
  ];
  expect(distinctNames(all)).toEqual(["Mac", "mac (1abc)", "Mini (2abc)", "Mini (3abc)", "Studio"]);
});
