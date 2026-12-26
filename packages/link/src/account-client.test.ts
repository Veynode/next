import { certify, createIdentity, createRoot, keyOfNames, sealName, signRemovals } from "@veynode/crypto";
import type { Certificate, Directory } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { AccountClient, type SignedIn } from "./account-client";

/** A computer that is signed in at a gateway which answers like this. */
async function signedIn(answer: (body: { name: string }) => Response | Promise<Response> = () => Response.json(null)) {
  const [root, identity, phone] = await Promise.all([createRoot(), createIdentity(), createIdentity()]);
  const certified = (id: string, kind: "computer" | "browser") =>
    certify(root.privateKey, { account: "ann", id, kind });
  const certificate = await certified(identity.publicKey, "computer");
  const name = await sealName("Mac", await keyOfNames(root.privateKey));
  const one = (certificate: Certificate) => ({ certificate, name, seen: 0, online: false });
  const directory: Directory = {
    devices: [one(certificate), one(await certified(phone.publicKey, "browser"))],
    removals: null,
    passkeys: [],
  };
  const gateway = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => answer((await request.json()) as { name: string }),
  });
  const url = `http://127.0.0.1:${gateway.port}`;
  let kept: SignedIn | undefined = {
    ...{ gateway: url, token: "t", account: "ann", email: "ann@example.com", root: root.publicKey },
    ...{ identity, certificate, directory, keys: { root: root.privateKey } },
  };
  const store = { now: () => kept, set: (next: SignedIn | undefined) => void (kept = next) };
  let called = "Mac";
  const client = new AccountClient({ kind: "computer", store, gateway: url, name: () => called });
  return {
    ...{ root, phone, directory, store, client, name },
    rename: (next: string) => (called = next),
    [Symbol.dispose]: () => void gateway.stop(true),
  };
}

test("a removal counts also when it comes with other news, and an older list does not bring the device back", async () => {
  using mac = await signedIn();
  const { client, directory, phone, root, store } = mac;
  const removals = await signRemovals(root.privateKey, { account: "ann", serial: 1, ids: [phone.publicKey] });
  const news = [directory, { ...directory, removals }, directory];
  await Promise.all(news.map((one) => client.hear(one)));
  expect(store.now()!.directory).toMatchObject({ devices: [{}], removals });
});

test("what the relay says while the gateway answers is newer than the answer", async () => {
  using mac: Awaited<ReturnType<typeof signedIn>> = await signedIn(async () => {
    const { directory } = mac;
    await mac.client.hear({ ...directory, devices: directory.devices.map((one) => ({ ...one, online: true })) });
    return Response.json(directory);
  });
  await mac.client.read();
  expect(mac.store.now()!.directory.devices.map(({ online }) => online)).toEqual([true, true]);
});

test("a device is signed out by its gateway, and not by a page that something on the way answers with", async () => {
  let refuse = () => new Response("<h1>Blocked</h1>", { status: 403 });
  using mac = await signedIn(() => refuse());
  expect(await mac.client.read()).toMatchObject({ devices: [{}, {}] });
  refuse = () => Response.json({ error: "This device does not belong to the account any more" }, { status: 403 });
  expect(await mac.client.read()).toBeNull();
  expect(mac.store.now()).toBeUndefined();
});

test("the gateway gets a name that looks different only when it is another one", async () => {
  const names: string[] = [];
  using mac = await signedIn(({ name }) => {
    names.push(name);
    return Response.json(mac.directory);
  });
  await mac.client.read();
  mac.rename("Studio");
  await mac.client.read();
  expect(names.map((name) => name === mac.name)).toEqual([true, false]);
});

test("right after signing in the account is shown without asking the gateway again, however often it is read", async () => {
  const asked: string[] = [];
  const gateway = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => {
      const { pathname } = new URL(request.url);
      asked.push(pathname);
      if (pathname === "/api/auth/sign-up/email")
        return Response.json({ user: { id: "ann" } }, { headers: { "set-auth-token": "t" } });
      // The account has no key yet.
      if (request.method === "GET") return Response.json({ error: "None" }, { status: 404 });
      const { certificate, name } = (await request.json()) as { certificate?: Certificate; name?: string };
      const devices = certificate ? [{ certificate, name, seen: 0, online: false }] : [];
      return Response.json({ devices, removals: null, passkeys: [] });
    },
  });
  try {
    let kept: SignedIn | undefined;
    const store = { now: () => kept, set: (next: SignedIn | undefined) => void (kept = next) };
    const url = `http://127.0.0.1:${gateway.port}`;
    const client = new AccountClient({ kind: "browser", store, gateway: url, name: () => "Safari" });
    const said = await client.signUp({ email: "ann@example.com", password: "correct horse battery staple 42" });
    expect(said.state).toBe("in");
    const before = asked.length;
    for (let times = 0; times < 2; times++)
      expect(await client.read({ toShow: true })).toMatchObject({ devices: [{ name: "Safari" }] });
    expect(asked.length).toBe(before);
    await client.read();
    expect(asked.slice(before)).toEqual(["/api/devices"]);
  } finally {
    await gateway.stop(true);
  }
});
