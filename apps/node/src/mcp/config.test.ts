import { expect, test } from "bun:test";

import { wordsOf } from "./config";

test("a command is parted as a shell would part it", () => {
  expect(wordsOf("npx -y @scope/server --port 80")).toEqual(["npx", "-y", "@scope/server", "--port", "80"]);
  expect(wordsOf(`node "/My Files/a.js" 'it is' --name="two words" a\\ b ""`)).toEqual([
    "node",
    "/My Files/a.js",
    "it is",
    "--name=two words",
    "a b",
    "",
  ]);
  // No shell reads it.
  expect(wordsOf("run $HOME ; rm | cat")).toEqual(["run", "$HOME", ";", "rm", "|", "cat"]);
  const path = String.raw`C:\tools\new.exe "C:\\My Files\\a.js" 'C:\it is'`;
  expect(wordsOf(path, true)).toEqual([
    String.raw`C:\tools\new.exe`,
    String.raw`C:\My Files\a.js`,
    String.raw`C:\it is`,
  ]);
});
