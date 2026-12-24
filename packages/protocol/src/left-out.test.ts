import { expect, test } from "bun:test";

import { beforePatch, writtenDiff } from "./left-out";

test("what a file was before comes out of what it is and its patch", () => {
  const now = "zero\none\nTWO\nnew\nthree\nfour\nfive\nsix\nseven\n";
  const patch = `Index: a
===================================================================
--- a
+++ a
@@ -1,4 +1,5 @@
 zero
 one
-two
+TWO
+new
 three
@@ -6,3 +7,2 @@
 five
-between
 six
`;
  expect(beforePatch(now, patch)).toBe("zero\none\ntwo\nthree\nfour\nfive\nbetween\nsix\nseven\n");
  // All of it is new, or all of it went.
  expect(beforePatch("a\n", "--- a\n+++ a\n@@ -0,0 +1,1 @@\n+a\n")).toBe("");
  // Without the indentation that all lines of it have, as OpenCode gives it.
  expect(beforePatch("{\n  a\n  c\n}\n", "--- a\n+++ a\n@@ -2,2 +2,2 @@\n a\n-b\n+c\n")).toBe("{\n  a\n  b\n}\n");
  expect(beforePatch("something else\n", patch)).toBeUndefined();
  expect(beforePatch(now, "no patch")).toBeUndefined();
});

test("a file that was written over has its diff only when the agent says what was there", () => {
  const call = { kind: "edit" as const, completed: true, path: "/a", written: "b\n" };
  const said = [{ type: "content" as const, content: { type: "text" as const, text: "Wrote file successfully." } }];
  const patch = "--- a\n+++ a\n@@ -1,1 +1,1 @@\n-a\n+b\n";
  expect(writtenDiff({ ...call, patch }, said)).toEqual({ type: "diff", path: "/a", oldText: "a\n", newText: "b\n" });
  expect(writtenDiff({ ...call, patch: undefined }, said)).toBeUndefined();
});
