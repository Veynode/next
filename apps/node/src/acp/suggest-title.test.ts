import { expect, test } from "bun:test";

import { titleIn } from "./suggest-title";

test("a title is taken out of what the agent answers", () => {
  expect(titleIn("Fix the header")).toBe("Fix the header");
  expect(titleIn('\n**Title: "Fix the header."**\n\nThis is about the page.')).toBe("Fix the header");
  expect(titleIn("标题：「断线重连的样式」。")).toBe("断线重连的样式");
  expect(titleIn("Move to Node.js")).toBe("Move to Node.js");
  expect(titleIn(" \n ")).toBe("");
});
