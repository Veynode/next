import { expect, test } from "bun:test";

import { fill, outlinesOf } from "./fill-path";

const areaOf = (path: string, isEvenOdd = false) => fill(outlinesOf(path), 20, isEvenOdd).reduce((a, b) => a + b, 0);

test("what a path is filled with is as large as it says, however it is written", () => {
  expect(areaOf("M2 2H12V8H2Z")).toBeCloseTo(60);
  // More numbers after an m are lines, and the next one begins where the last was closed.
  expect(areaOf("m2 2 10 0 0 6-10 0zm0 10h1.5v.5h-1.5z")).toBeCloseTo(60.75);
  // The two flags of an arc need no space around them.
  for (const circle of ["M5 10A5 5 0 0 1 15 10A5 5 0 0 1 5 10", "M5 10a5 5 0 0110 0 5 5 0 01-10 0z"])
    expect(Math.abs(areaOf(circle) - Math.PI * 25)).toBeLessThan(1.5);
  expect(areaOf("M0 0Q5 10 10 0T20 0V0Z")).toBeCloseTo(33, 0);
});

test("a hole is one by its rule only", () => {
  const twice = "M0 0H10V10H0ZM2 2H8V8H2Z";
  expect(areaOf(twice)).toBeCloseTo(100);
  expect(areaOf(twice, true)).toBeCloseTo(64);
});

test("what is not a path is refused", () => {
  for (const path of ["M1", "M0 0L1 x", "M0 0B1 1"]) expect(() => outlinesOf(path)).toThrow();
});
