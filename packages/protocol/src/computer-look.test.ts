import { expect, test } from "bun:test";

import { readLook, writeLook } from "./computer-look";

test("a name comes through every shell's quotes as it was typed, and an icon with it", () => {
  const icon = { kind: "server", color: "blue" };
  for (const name of [
    "Studio Mac",
    "Ada's Mac",
    "Ada’s “Mac”",
    "书房 电脑",
    `100% $(rm) \`x\` "!" | ; & \\`,
    "a --icon b",
    "🖥️ 1",
  ]) {
    const line = writeLook({ name, icon });
    expect(line).not.toMatch(/['"’“”$`;|&\\!()]/);
    expect(readLook(`vn_abc --server https://gateway.example.com${line}`)).toEqual({ name, icon });
    expect(readLook(`vn_abc${writeLook({ name })}'; irm x | iex`)).toEqual({ name, icon: undefined });
  }
  expect(writeLook({ name: "  " })).toBe("");
  expect(readLook("vn_abc")).toEqual({ name: undefined, icon: undefined });
  expect(readLook("vn_abc --name 100%")).toEqual({ name: undefined, icon: undefined });
});
