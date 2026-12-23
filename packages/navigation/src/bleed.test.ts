import { describe, expect, test } from "bun:test";
import { barsOverPage, bleedFor, edgesFor } from "./bleed";

const phone = (version: string, extra = {}) => ({
  userAgent: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${version} Mobile/15E148 Safari/604.1`,
  platform: "iPhone",
  maxTouchPoints: 5,
  ...extra,
});

describe("where the browser's bars lie over the page", () => {
  test("a Safari tab from iOS 26 on, on an iPhone or an iPad", () => {
    expect(barsOverPage(phone("Version/26.0"))).toBe(true);
    expect(barsOverPage(phone("Version/27.3", { standalone: false }))).toBe(true);
    const ipad = {
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/27.0 Safari/605.1.15",
      platform: "MacIntel",
    };
    expect(barsOverPage({ ...ipad, maxTouchPoints: 5 })).toBe(true);
    expect(barsOverPage({ ...ipad, maxTouchPoints: 0 })).toBe(false); // a Mac
  });

  test("not before, not on the home screen, not in another browser", () => {
    expect(barsOverPage(phone("Version/18.7"))).toBe(false);
    expect(barsOverPage(phone("Version/27.3", { standalone: true }))).toBe(false);
    expect(barsOverPage(phone("CriOS/143.0"))).toBe(false);
    expect(
      barsOverPage({
        userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36",
        platform: "Linux",
        maxTouchPoints: 5,
      }),
    ).toBe(false);
  });
});

test("how far the page runs past the window: enough for either end, whatever the split", () => {
  expect(bleedFor({ screen: 874, window: 714 })).toEqual({ top: 72, bottom: 160 }); // iPhone 18 Pro
  expect(bleedFor({ screen: 667, window: 627 })).toEqual({ top: 40, bottom: 40 });
  expect(bleedFor({ screen: 714, window: 714 })).toEqual({ top: 0, bottom: 0 });
  expect(bleedFor({ screen: 1210, window: 500 })).toEqual({ top: 72, bottom: 200 }); // a small window on an iPad
});

test("where the screen ends, on phones that were measured, and nothing where the bars are others", () => {
  expect(edgesFor({ screen: 874, window: 714 })).toEqual({ top: 62, bottom: 98 }); // iPhone 17
  expect(edgesFor({ screen: 667, window: 549 })).toEqual({ top: 20, bottom: 98 }); // iPhone SE
  expect(edgesFor({ screen: 874, window: 760 })).toEqual({ top: 0, bottom: 0 }); // less than any status bar left
  expect(edgesFor({ screen: 874, window: 660 })).toEqual({ top: 0, bottom: 0 }); // the tall bars of two rows
});
