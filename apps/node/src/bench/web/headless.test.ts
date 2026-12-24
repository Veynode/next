import { expect, test } from "bun:test";

import { agentFor, withWindow } from "./headless";

const CHROMIUM = { brand: "Chromium", version: "159" };
const said = (brand: string) => ({
  userAgent: "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/159.0.0.0 Safari/537.36",
  userAgentMetadata: {
    platform: "Linux",
    brands: [{ brand, version: "159" }, CHROMIUM],
    fullVersionList: [{ brand, version: "159.0.0.0" }],
  },
});

test("a browser without a window says what it says with one", () => {
  const brandsOf = (brand: string, id: string) => withWindow(said(brand), id).userAgentMetadata.brands;
  expect(withWindow(said("Brave"), "brave").userAgent).toBe(
    "Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0.0.0 Safari/537.36",
  );
  expect(brandsOf("Brave", "brave")).toEqual([{ brand: "Brave", version: "159" }, CHROMIUM]);
  expect(brandsOf("HeadlessChrome", "chrome-beta")).toEqual([{ brand: "Google Chrome", version: "159" }, CHROMIUM]);
  expect(brandsOf("HeadlessChrome", "chromium")).toEqual([CHROMIUM]);
});

test("as a phone it is the same browser, and no phone any more when that is over", () => {
  const agent = withWindow(said("Brave"), "brave");
  const phone = agentFor(agent, { userAgent: "Phone", userAgentMetadata: { platform: "Android" } });
  expect(phone).toMatchObject({
    userAgent: "Phone",
    userAgentMetadata: { platform: "Android", brands: [{}, CHROMIUM] },
  });
  expect(agentFor(agent, { userAgent: "" })).toEqual(agent);
});
