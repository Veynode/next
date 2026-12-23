import { expect, test } from "bun:test";

import { sandboxDocument, sandboxResponse, sandboxUrl, sharedSandboxResponse } from "./sandbox";

const PAGE = "http://127.0.0.1:5330";
const policyOf = (csp: object) =>
  sandboxResponse(new URL(sandboxUrl("http://app-1.localhost:1", csp)), [PAGE])!.headers.get(
    "content-security-policy",
  )!;

test("an App that declares nothing reaches nothing, and only Veynode can show it", () => {
  const policy = policyOf({});
  expect(policy).toContain("default-src 'none'");
  // Only what it made itself.
  expect(policy).toContain("connect-src blob: data:;");
  expect(policy.replace(PAGE, "")).not.toMatch(/https?:|wss?:|\*|'self'/);
  expect(policy).toContain("frame-src 'none'");
  expect(policy).toContain(`frame-ancestors ${PAGE}`);
});

test("declared domains go where they belong", () => {
  const policy = policyOf({ connectDomains: ["wss://a.example.com"], resourceDomains: ["https://*.cdn.example"] });
  expect(policy).toContain("connect-src blob: data: wss://a.example.com;");
  expect(policy).toContain("script-src 'unsafe-inline' 'unsafe-eval' blob: data: https://*.cdn.example;");
});

test("what is not a plain origin cannot get into the policy", () => {
  const bad = [
    "*",
    "https:",
    "https://a.com; script-src *",
    "https://a.com https://b.com",
    "'unsafe-eval'",
    "data:",
    7,
  ];
  const policy = policyOf({ connectDomains: bad, resourceDomains: bad, frameDomains: bad, baseUriDomains: bad });
  expect(policy).toBe(policyOf({}));
});

test("only its own path is the sandbox's, and nonsense in the address declares nothing", () => {
  expect(sandboxResponse(new URL("http://app-1.localhost:1/link"), [PAGE])).toBeUndefined();
  for (const csp of ["{", "null", "[]", '{"connectDomains":"https://a.com"}']) {
    const url = new URL(`http://app-1.localhost:1/app?csp=${encodeURIComponent(csp)}`);
    expect(sandboxResponse(url, [PAGE])!.headers.get("content-security-policy")).toBe(policyOf({}));
  }
});

test("as a document it has the same rules, before anything of it runs", () => {
  const csp = { connectDomains: ["https://a.example.com"] };
  const page = sandboxDocument(sandboxUrl("http://app-1.localhost:1", csp));
  const [, rules] = /content="([^"]*)"><script>/.exec(page)!;
  expect(policyOf(csp)).toBe(`${rules}; frame-ancestors ${PAGE}`);
  // On a host with pages of our own it has not their origin, whoever opens it.
  const shared = sharedSandboxResponse(new URL(sandboxUrl("https://example.com", csp)));
  expect(shared.headers.get("content-security-policy")).toBe(
    `${rules}; frame-ancestors 'self'; sandbox allow-scripts allow-forms`,
  );
});
