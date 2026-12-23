import { expect, test } from "bun:test";

import { addressOf, withoutSecrets } from "./web";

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
