import { expect, test } from "bun:test";

import { folded, marked, wordsIn } from "./search";

test("capitals, accents and how they are written count for nothing", () => {
  expect(wordsIn("  CAFÉ cafe\u0301  Straße 登录 ")).toEqual(["cafe", "straße", "登录"]);
  expect(wordsIn("ΟΔΟΣ οδος οδοσ")).toEqual(["οδοσ"]);
  expect(folded("한글 が".normalize("NFD"))).toBe("한글 が");
  expect(folded("İstanbul Ünïcödé 한국어")).toBe("istanbul unicode 한국어");
});

test("what was found is marked in the line as it was written", () => {
  expect(marked("Le Cafe\u0301 du coin, un CAFÉ", ["cafe"])).toEqual(["Le ", "Café", " du coin, un ", "CAFÉ"]);
  expect(marked("登录页面的登录", ["登录"])).toEqual(["", "登录", "页面的", "登录"]);
  // Two that lie over each other are one piece, and letters that are longer or shorter when folded move nothing.
  expect(marked("İİ 🎉 login page", ["login", "in p"])).toEqual(["İİ 🎉 ", "login p", "age"]);
  expect(marked("nothing", [])).toEqual(["nothing"]);
});
