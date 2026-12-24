import { expect, test } from "bun:test";

import { fileLink, linkedFile } from "./links";
import { inFolder, pathIn, withoutFolder } from "./paths";

test("what an agent on Windows says of a file is in the folder, whichever way it writes it", () => {
  const folder = "C:/Users/me/w";
  expect(inFolder("C:\\Users\\me\\w\\src\\a.ts", folder)).toBe("src/a.ts");
  expect(inFolder("C:/Users/me/other/a.ts", folder)).toBe("C:/Users/me/other/a.ts");
  expect(withoutFolder("Read C:\\Users\\me\\w\\a.ts and C:/Users/me/w/b.ts", folder)).toBe("Read a.ts and b.ts");
  expect(pathIn("file:///C:/a%20b.ts")).toBe("C:/a b.ts");
});

test("elsewhere a backslash is a part of a name", () => {
  expect(inFolder("/w/a\\b", "/w")).toBe("a\\b");
  expect(withoutFolder("/w/a\\b", "/w")).toBe("a\\b");
});

test("a disk is no protocol", () => {
  expect(linkedFile("C:\\w\\a.ts")).toBe("C:\\w\\a.ts");
  expect(fileLink("C:/w/a.ts:12")).toEqual({ path: "C:/w/a.ts", lines: [12, 12] });
  expect(linkedFile("mailto:me@example.com")).toBeUndefined();
});
