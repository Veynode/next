import { expect, test } from "bun:test";

import { onceFree, onceFreeSync } from "./held";

const held = () => Object.assign(new Error("held"), { code: "EBUSY" });

test("what is held on Windows is tried again, and elsewhere it is an error at once", async () => {
  let left = 2;
  const act = () => {
    if (left-- > 0) throw held();
    return "done";
  };
  expect(await onceFree(async () => act(), true)).toBe("done");
  left = 2;
  expect(onceFreeSync(act, true)).toBe("done");
  left = 2;
  expect(() => onceFreeSync(act, false)).toThrow("held");
  expect(left).toBe(1);
});
