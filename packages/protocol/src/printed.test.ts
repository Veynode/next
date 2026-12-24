import { expect, test } from "bun:test";

import { beginning, plainBody, plainHeaders, plainText, print, printAll, writtenLine } from "./printed";

const text = (value: string) => ({ type: "string", value });

test("a text is not cut within an emoji", () => {
  expect(beginning("ab😀", 3)).toBe("ab");
  expect(beginning("ab😀c", 4)).toBe("ab😀");
});

test("a call of the console is written as a browser writes it", () => {
  const list = {
    type: "object",
    subtype: "array",
    preview: {
      ...{ type: "object", subtype: "array", description: "Array(3)", overflow: true },
      properties: [
        { name: "0", type: "number", value: "1" },
        { name: "1", type: "string", value: "a" },
      ],
    },
  };
  const said = [text("%cHi %s, 100%%"), text("color: red"), text("Ann"), list, { type: "undefined" }, text("b")];
  expect(printAll(said)).toBe('Hi Ann, 100% [1, "a", …] undefined b');
});

test("a stack is without the libraries, unless there is nothing else", () => {
  const app = "    at save (http://localhost:5173/src/App.jsx?t=1798:3:9)";
  const lib = "    at run (http://localhost:5173/node_modules/.vite/deps/react.js?v=ab12:1:1)";
  const error = (description: string) => ({ type: "object", subtype: "error", description });
  expect(print(error(["Error: No", app, lib, lib].join("\n")))).toBe(
    "Error: No\n    at save (http://localhost:5173/src/App.jsx:3:9)",
  );
  expect(print(error(["Error: No", lib].join("\n")))).toContain("react.js:1:1");
});

test("what goes to an agent does not sign anybody in", () => {
  expect(plainText("GET http://localhost:1/x?q=1&access_token=abc 401 (http://localhost:1/a.js:3:9)")).toBe(
    "GET http://localhost:1/x?q=1&access_token=hidden 401 (http://localhost:1/a.js:3:9)",
  );
  expect(writtenLine({ level: "error", text: 'Sent Bearer abc and { token: "x" }', from: "a.js:3", times: 2 })).toBe(
    "error: Sent Bearer (hidden) and { token: (hidden) } (2 times)  (a.js:3)",
  );
  expect(plainHeaders({ Accept: "*/*", Cookie: "a=b", "X-Api-Key": "k" })).toEqual([
    ["Accept", "*/*"],
    ["Cookie", "(hidden)"],
    ["X-Api-Key", "(hidden)"],
  ]);
  expect(plainBody('{"name":"Ann","password":"a \\"b\\"","n":1,"access_token": "x"}')).toBe(
    '{"name":"Ann","password":(hidden),"n":1,"access_token": (hidden)}',
  );
  expect(plainBody("name=Ann&password=abc&code=1")).toBe("name=Ann&password=(hidden)&code=(hidden)");
  expect(plainBody('{"code":"NOT_VALID","author":"Ann","token":["a","b"],"said":"No Bearer abc"}')).toBe(
    '{"code":"NOT_VALID","author":"Ann","token":(hidden),"said":"No Bearer (hidden)"}',
  );
  const part = (name: string, value: string) =>
    `--x\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
  expect(plainBody(`${part("name", "Ann")}${part("password", "a\r\nb")}--x--`)).toBe(
    `${part("name", "Ann")}${part("password", "(hidden)")}--x--`,
  );
});

test("a long answer in one piece is dealt with at once", () => {
  const began = performance.now();
  plainBody("a".repeat(20_000));
  plainBody(" ".repeat(20_000));
  expect(performance.now() - began).toBeLessThan(500);
});
