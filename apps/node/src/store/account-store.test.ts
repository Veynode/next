import { createIdentity } from "@veynode/crypto";
import { AccountClient } from "@veynode/link";
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { AccountStore } from "./account-store";

const home = mkdtempSync(join(tmpdir(), "veynode-account-"));
const identity = createIdentity();
afterEach(() => rmSync(home, { recursive: true, force: true }));

test("a computer that was signed out elsewhere is, and its token goes to no other service", async () => {
  let isKnown = true;
  const asked: (string | null)[] = [];
  using service = Bun.serve({
    port: 0,
    fetch: (request) => {
      asked.push(request.headers.get("authorization"));
      if (new URL(request.url).pathname === "/api/sign-in") return Response.json({ token: "t1" });
      return isKnown
        ? Response.json({ email: "ann@example.com", devices: [] })
        : Response.json({ error: "You are signed out" }, { status: 401 });
    },
  });
  const at = `http://127.0.0.1:${service.port}`;
  const open = (where: string) =>
    new AccountClient({
      service: where,
      kind: "computer",
      store: new AccountStore(home, where),
      identity: () => identity,
      name: () => "Mac",
    });

  await open(at).signIn({ email: "ann@example.com", code: "123456" });
  expect(await open(at).read()).toMatchObject({ email: "ann@example.com", here: (await identity).publicKey });
  expect(asked).toEqual([null, "Bearer t1"]);
  expect(await open("http://127.0.0.1:1").read()).toBeNull();

  isKnown = false;
  expect(await open(at).read()).toBeNull();
  expect(await open(at).read()).toBeNull();
  expect(asked).toHaveLength(3);
});
