import { createIdentity, createKeptIdentity, type Identity } from "@veynode/crypto";
import { ask, ASK, type Asking, Connection, createNonce, relayed } from "@veynode/link";
import { afterEach, expect, setSystemTime, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ComputerStore } from "../store/computer-store";
import { Browsers } from "./browsers";

const ends: (() => void)[] = [];
afterEach(() => {
  setSystemTime();
  for (const end of ends.splice(0)) end();
});

function computer() {
  const home = mkdtempSync(join(tmpdir(), "veynode-browsers-"));
  const store = new ComputerStore(home);
  const served: string[] = [];
  let told = () => {};
  const browsers = new Browsers({
    store,
    name: () => "Mac",
    serve: (_, why) => {
      served.push(why);
      told();
    },
    onChange: () => told(),
  });
  ends.push(
    () => browsers.stop(),
    () => rmSync(home, { recursive: true, force: true }),
  );
  const until = async (is: () => boolean) => {
    while (!is()) await new Promise<void>((resolve) => (told = resolve));
  };
  return { store, browsers, served, until };
}

/** A browser's connection to it, over a relay that passes on what it gets. */
async function connect({ store, browsers }: ReturnType<typeof computer>, me: Identity, name = "Safari on iPhone") {
  const { publicKey: key } = await store.identity();
  type End = {
    send(data: string | Uint8Array): void;
    close(): void;
    onmessage?: (event: { data: string | ArrayBuffer }) => void;
    onclose?: () => void;
  };
  const pass = (to: () => End): End => ({
    send: (data) =>
      queueMicrotask(() => to().onmessage?.({ data: typeof data === "string" ? data : data.slice().buffer })),
    close: () => queueMicrotask(() => [here, there].forEach((one) => one.onclose?.())),
  });
  const here = pass(() => there);
  const there = pass(() => here);
  browsers.take(there as unknown as WebSocket);
  const { wire, hear } = relayed({ send: (data) => here.send(data), close: () => here.close() });
  const ready = Promise.withResolvers<void>();
  const gone = Promise.withResolvers<"forgotten" | "closed">();
  const connection = Connection.start(
    wire,
    me,
    key,
    { name, addresses: [] },
    {
      ready: () => (ready.resolve(), true),
      stream: (stream) => stream.close(),
      forgotten: () => gone.resolve("forgotten"),
      closed: () => gone.resolve("closed"),
    },
  );
  here.onmessage = ({ data }) => {
    const heard = hear(typeof data === "string" ? data : new Uint8Array(data));
    if (heard !== undefined) connection.hear(heard);
  };
  here.onclose = () => connection.ended();
  await ready.promise;
  return {
    connection,
    gone: gone.promise,
    /** What it hears, up to the first of these. */
    asks: (asking: Asking, last: RegExp) =>
      new Promise<string[]>((resolve) => {
        const heard: string[] = [];
        const hears = (one: string) => {
          heard.push(one);
          if (last.test(one)) resolve(heard);
        };
        void ask(
          connection.open(ASK),
          { browser: me.publicKey, computer: key, asking },
          { number: hears, said: hears },
        );
      }),
  };
}
const NUMBER = /^\d{6}$/;
const asked = (mac: ReturnType<typeof computer>) => mac.until(() => mac.browsers.told().asking !== null);

test("a browser is let in by the number that both show, also when its connection went meanwhile", async () => {
  const mac = computer();
  const me = await createKeptIdentity();
  const asking: Asking = { nonce: createNonce() };
  const first = await connect(mac, me, "Safari \u001b[2Jon iPhone");
  const [number] = await first.asks(asking, NUMBER);
  await asked(mac);
  expect(mac.browsers.told()).toEqual({ known: [], asking: { name: "Safari [2Jon iPhone", number: number! } });
  first.connection.close();
  expect(() => mac.browsers.answer("another", true)).toThrow("does not ask any more");
  mac.browsers.answer(number!, true);
  expect(await (await connect(mac, me)).asks(asking, /allowed/)).toEqual([number!, "allowed"]);

  const tabs = [await connect(mac, me), await connect(mac, me)];
  for (const { connection } of tabs) connection.open("");
  await mac.until(() => mac.served.length === 2);
  expect(mac.browsers.told().known).toMatchObject([{ id: me.publicKey, online: true }]);
  // Signed out in the account.
  mac.browsers.only(["another device"]);
  expect(await Promise.all(tabs.map(({ gone }) => gone))).toEqual(["forgotten", "forgotten"]);
  expect(mac.store.browsers()).toEqual([]);
});

test("one that was not let in reaches nothing, and no other asks while one does", async () => {
  const mac = computer();
  const one = await connect(mac, await createIdentity());
  one.connection.open("");
  expect(await one.gone).toBe("forgotten");
  expect(mac.served).toEqual([]);
  await (await connect(mac, await createIdentity())).asks({ nonce: createNonce() }, NUMBER);
  await asked(mac);
  const other = await connect(mac, await createIdentity());
  expect(await other.asks({ nonce: createNonce() }, /./)).toEqual(["busy"]);
});

test("nobody gets many numbers to choose from", async () => {
  const mac = computer();
  const { asks } = await connect(mac, await createIdentity());
  const next = async () => (await asks({ nonce: createNonce() }, /./))[0]!;
  for (let i = 0; i < 5; i++) expect(await next()).toMatch(NUMBER);
  expect(await next()).toBe("busy");
  setSystemTime(Date.now() + 5 * 60_000);
  expect(await next()).toMatch(NUMBER);
});
