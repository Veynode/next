import { expect, test } from "bun:test";

import { filesOf } from "./file-apps";

const declaring = (entrypoints: unknown) =>
  filesOf({ name: "view", inputSchema: { type: "object" }, _meta: { "com.google.antigravity/ui": { entrypoints } } });

test("the files an App opens are read as Antigravity has them, and what is not that is left out", () => {
  expect(declaring([{ type: "file", title: " Viewer ", extensions: ["STL", ".tar.GZ", "stl", "", ".", 3] }])).toEqual([
    { title: "Viewer", extensions: [".stl", ".tar.gz"] },
  ]);
  const odd = [null, "file", { type: "aux_pane" }, { type: "file" }, { type: "file", extensions: ".stl" }];
  expect(declaring([...odd, { type: "file", extensions: [] }, { type: "file", title: 1, extensions: [".a"] }])).toEqual(
    [{ title: undefined, extensions: [".a"] }],
  );
  for (const none of [undefined, null, {}, "file"]) expect(declaring(none)).toEqual([]);
});
