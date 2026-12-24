import { expect, test } from "bun:test";

import { listedIn } from "./registry";

const SHA = "a".repeat(64);
const agent = (id: string, distribution: object, more: object = {}) => ({
  ...{ id, name: id, version: "1.0.0", authors: ["Me <me@example.com>"], distribution },
  ...more,
});
const listed = (...agents: object[]) => listedIn(JSON.stringify({ agents }), "darwin-arm64");
const downloads = (...agents: object[]) => listed(...agents).map(({ download }) => download);

test("a package is installed in one version only", () => {
  const npx = (name: string) => agent("a", { npx: { package: name, args: ["--acp"] } });
  expect(downloads(npx("@some/agent@2.11.0"))).toEqual([
    { kind: "npm", name: "@some/agent", version: "2.11.0", args: ["--acp"], env: {} },
  ]);
  expect(downloads(npx("agent"), npx("agent@latest"), npx("agent@^1.0.0"), npx("--registry=x"))).toEqual(
    Array(4).fill(undefined),
  );
});

test("a file is only got when the registry says what is in it, and it is for this computer", () => {
  const file = (system: string, sha256?: string) =>
    agent("a", { binary: { [system]: { archive: "https://example.com/a.tar.gz", cmd: "./a", sha256 } } });
  expect(downloads(file("darwin-aarch64", SHA))).toMatchObject([{ kind: "file", sha256: SHA, program: "./a" }]);
  expect(downloads(file("darwin-aarch64"), file("darwin-aarch64", "abc"), file("linux-x86_64", SHA))).toEqual(
    Array(3).fill(undefined),
  );
});

test("one that is not as it should be is left out, and the others stay", () => {
  const good = agent("good", {});
  const all = [agent("../up", {}), agent("bad-version", {}, { version: "../1" }), { id: "nothing" }, good];
  expect(listed(...all, agent("claude-acp", {})).map(({ id }) => id)).toEqual(["good"]);
});
