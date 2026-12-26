import { expect, test } from "bun:test";

import { packageOf } from "./npx";

test("the package of a command is known, and whether a new start brings its newest version", () => {
  const latest = { name: "@ann/notes", spec: "@ann/notes@latest", isLatest: true };
  expect(packageOf("npx -y @ann/notes@latest --stdio /")).toEqual(latest);
  expect(packageOf('"/opt/my tools/npx" --yes @ann/notes@latest')).toEqual(latest);
  expect(packageOf("npx notes")).toEqual({ name: "notes", spec: "notes", isLatest: false });
  expect(packageOf("npx -y notes@1.2.3")).toEqual({ name: "notes", spec: "notes@1.2.3", isLatest: false });
  expect(packageOf("npx --package=notes run")).toBeUndefined();
  expect(packageOf("npx ../notes")).toBeUndefined();
  expect(packageOf("node notes@latest")).toBeUndefined();
});
