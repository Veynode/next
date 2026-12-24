import { expect, test } from "bun:test";

import { addressOf, AUTO_ENGINE, engineOf, OWN_ENGINE, siteIn, withoutSecrets, yoursOf } from "./web";

test("a site is the name of its host, however it was written", () => {
  const same = ["bank.example", " Bank.Example ", "https://bank.example/login?a=b", "*.bank.example", ".bank.example"];
  for (const written of [...same, "bank.example:8443", "bank.example.", "https://ann:pw@bank.example"])
    expect(siteIn(written)).toBe("bank.example");
  expect(["bücher.example", "nas", "192.168.1.4", "[::1]:80"].map(siteIn)).toEqual([
    "xn--bcher-kva.example",
    "nas",
    "192.168.1.4",
    "[::1]",
  ]);
  for (const none of ["", "my bank", "ba*k.example", "bank.example, mail.example", "https:bank.example"])
    expect(siteIn(none)).toBeUndefined();
});

test("what is an address is not looked for on the web", () => {
  const addresses = {
    "3000": "http://localhost:3000/",
    ":5173/a": "http://localhost:5173/a",
    "localhost:5173": "http://localhost:5173/",
    "example.com/a?b": "https://example.com/a?b",
    "192.168.1.4:80": "http://192.168.1.4/",
    "raspberrypi:8080": "http://raspberrypi:8080/",
    "ann:pw@example.com": "https://ann:pw@example.com/",
    "ann:pw@localhost:3000": "http://ann:pw@localhost:3000/",
    "http://localhost:5173": "http://localhost:5173/",
  };
  for (const [written, address] of Object.entries(addresses)) expect(addressOf(written)).toBe(address);
  for (const words of [
    "word",
    "1984 orwell",
    "16:9",
    "3:30",
    "note: milk",
    "ann@example.com",
    "mailto:ann@example.com",
  ])
    expect(addressOf(words)).toStartWith("https://www.google.com/search?q=");
});

test("the person's own browser shows pages only when that is chosen, and not where an empty one was", () => {
  const own = { isInstalled: false, bytes: 0 };
  const [arc, brave] = [
    { id: "arc", name: "Arc", onlyYours: true },
    { id: "brave", name: "Brave" },
  ];
  const auto = { engine: AUTO_ENGINE };
  expect(engineOf({ found: [arc], own }, auto)).toBeUndefined();
  expect(engineOf({ found: [arc, brave], own }, auto)).toBe("brave");
  expect(engineOf({ found: [arc, brave], own }, { engine: "yours/arc" })).toBe("yours/arc");
  expect(engineOf({ found: [arc, brave], own }, { engine: "arc" })).toBe("brave");
  expect(engineOf({ found: [arc, brave], own }, { engine: "brave" })).toBe("brave");
  expect(yoursOf({ found: [arc, brave] }, { engine: "brave" })).toBeUndefined();
  expect(engineOf({ found: [arc, brave], own: { ...own, isInstalled: true } }, auto)).toBe(OWN_ENGINE);
});

test("an address is told without what signs somebody in", () => {
  expect(withoutSecrets("http://a:pw@localhost:1/x?q=1&access_token=abc&code=1&author=2")).toBe(
    "http://hidden:hidden@localhost:1/x?q=1&access_token=hidden&code=hidden&author=2",
  );
  expect(withoutSecrets("https://a.test/cb#access_token=abc&state=1")).toBe(
    "https://a.test/cb#access_token=hidden&state=1",
  );
  expect(withoutSecrets("https://a.test/#/authors?token=abc")).toBe("https://a.test/#/authors?token=hidden");
  expect(withoutSecrets("src/App.tsx:3")).toBe("src/App.tsx:3");
});
