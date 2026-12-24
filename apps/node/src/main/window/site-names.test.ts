import { expect, test } from "bun:test";

import { sitesWith } from "./site-names";

const cookie = (domain: string, httpOnly = true) => ({ domain, httpOnly });

test("a site is as wide as the cookies it shares", () => {
  const cookies = [cookie(".example.com"), cookie("mail.example.com"), cookie("a.github.io"), cookie("b.github.io")];
  const hosts = ["mail.example.com", "www.example.com", "a.github.io", "b.github.io"];
  expect(sitesWith(hosts, cookies)).toEqual(["a.github.io", "b.github.io", "example.com"]);
});

test("one is part of another that has the hosts below it too", () => {
  const cookies = [cookie("app.example.com"), cookie(".example.com")];
  expect(sitesWith(["app.example.com", "example.com"], cookies)).toEqual(["example.com"]);
  expect(sitesWith(["app.example.com"], [cookie("app.example.com")])).toEqual(["app.example.com"]);
});

test("neither what was never open in a tab is one, nor what keeps only what its scripts read", () => {
  const cookies = [cookie(".tracker.net"), cookie("news.example", false), cookie("notexample.com")];
  expect(sitesWith(["news.example", "example.com"], cookies)).toEqual([]);
});
