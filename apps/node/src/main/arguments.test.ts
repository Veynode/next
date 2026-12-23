import { expect, test } from "bun:test";

import { readCommand, Usage } from "./arguments";

test("options alone are those of start, and help is asked for in any place", () => {
  expect(readCommand([])).toEqual({ name: "start", words: [], options: {} });
  expect(readCommand(["--gateway", "--gateway-port=9000"])).toEqual({
    ...{ name: "start", words: [], options: { gateway: true, "gateway-port": "9000" } },
  });
  expect(readCommand(["--version"]).name).toBe("version");
  expect(readCommand(["login", "--help"]).name).toBe("help");
});

test("what a command does not know is refused, not left out", () => {
  for (const words of [["halt"], ["toString"], ["stop", "--yes"], ["stop", "now"], ["login", "--name"], ["--json"]])
    expect(() => readCommand(words)).toThrow(Usage);
});
