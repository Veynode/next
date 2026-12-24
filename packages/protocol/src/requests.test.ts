import { expect, test } from "bun:test";

import { InvalidRequest, parseRequest } from "./requests";

const request = (method: string, params: unknown) => JSON.stringify({ id: 7, method, params });

test("a request comes out with its params", () => {
  const prompt = [
    { type: "text" as const, text: "Fix the test" },
    { type: "file" as const, name: "notes.pdf", data: "AA==" },
  ];
  expect(parseRequest(request("session/prompt", { sessionId: "a", id: "p", prompt }))).toEqual({
    id: 7,
    method: "session/prompt",
    params: { sessionId: "a", id: "p", prompt },
  });
});

test("what the version does not know is refused, with the id to answer to", () => {
  for (const text of [
    request("session/explode", {}),
    request("toString", {}),
    request("session/prompt", { sessionId: "a", id: "p", prompt: [] }),
    request("session/prompt", {
      sessionId: "a",
      id: "p",
      prompt: [{ type: "resource_link", uri: "file:///etc/passwd" }],
    }),
    request("session/answer", { sessionId: "a", requestId: "r", answer: { kind: "cancelled" } }),
  ]) {
    let error: unknown;
    try {
      parseRequest(text);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(InvalidRequest);
    expect((error as InvalidRequest).id).toBe(7);
  }
});

test("what is wrong with a request begins with words for the person", () => {
  const refused = (method: string, params: unknown) => {
    try {
      return parseRequest(request(method, params));
    } catch (error) {
      return (error as Error).message;
    }
  };
  const config = { command: "npx files", env: {} };
  expect(refused("server/add", { name: "@scope/files", config })).toMatch(/^A name has .* \(server\/add, name\)$/);
  expect(refused("server/add", { name: "files", config: { url: "https://", headers: {} } })).toBe(
    "This is not a web address (server/add, config, url)",
  );
});

test("a secret that is refused is not in the error", () => {
  for (const secret of ["made-up\n", `made-up${"!".repeat(4000)}`])
    expect(() => parseRequest(request("session/secret", { sessionId: "a", requestId: "r", secret }))).toThrow(
      /^(?![\s\S]*made-up)/,
    );
});

test("what is not a request at all throws", () => {
  expect(() => parseRequest("hello")).toThrow();
  expect(() => parseRequest(JSON.stringify({ method: "folder/list" }))).toThrow();
});
