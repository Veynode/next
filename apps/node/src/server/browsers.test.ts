import { createIdentity, createKeptIdentity, type Identity } from "@veynode/crypto";
import { ask, ASK, type Asking, Connection, createNonce, GIVE_UP, relayed, type Stream } from "@veynode/link";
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
    () => browsers.hangUp(),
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
  let stream: Stream | undefined;
  return {
    connection,
    giveUp: () => stream?.send(GIVE_UP),
    gone: gone.promise,
    /** What it hears, up to the first of these. */
    asks: (asking: Asking, last: RegExp) =>
      new Promise<string[]>((resolve) => {
        const heard: string[] = [];
        const hears = (one: string) => {
          heard.push(one);
          if (last.test(one)) resolve(heard);
        };
        stream = connection.open(ASK);
        void ask(stream, { browser: me.publicKey, computer: key, asking }, { number: hears, said: hears });
      }),
  };
}
const NUMBER = /^\d{6}$/;
const asked = (mac: ReturnType<typeof computer>) => mac.until(() => mac.browsers.told().asking !== null);

test("a browser is let in by the number that both show, also when its connection went meanwhile", async () => {
  const mac = computer();
  const me = await createKeptIdentity();
  const asking: Asking = { nonce: createNonce() };
  const first = await connect(mac, me, "Safari \u001b[2Jon iPhone, which shows 123 456");
  const [number] = await first.asks(asking, NUMBER);
  await asked(mac);
  expect(mac.browsers.told()).toEqual({
    known: [],
    asking: { name: "Safari Jon iPhone which shows", number: number! },
  });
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
  const asking = await connect(mac, await createIdentity());
  await asking.asks({ nonce: createNonce() }, NUMBER);
  await asked(mac);
  const other = await connect(mac, await createIdentity());
  expect(await other.asks({ nonce: createNonce() }, /./)).toEqual(["busy"]);
  asking.giveUp();
  await mac.until(() => mac.browsers.told().asking === null);
  expect((await other.asks({ nonce: createNonce() }, /./))[0]).toMatch(NUMBER);
});

test("one that was not let in cannot fill the memory with what it says", async () => {
  const { connection, gone } = await connect(computer(), await createIdentity());
  const stream = connection.open(ASK);
  for (let i = 0; i < 8; i++) stream.send(new Uint8Array(1024 * 1024));
  expect(await gone).toBe("closed");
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
