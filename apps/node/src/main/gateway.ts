import { RELAY, RELAY_PING, RELAY_PONG, RelayEnd, sharedSandboxResponse } from "@veynode/protocol";
import {
  ACCOUNT_TABLES,
  type Database as Tables,
  DEVICE_TABLES,
  Devices,
  Gateway,
  LOGIN_TABLE,
  MOST_BYTES,
  OwnAccounts,
  Relay,
} from "@veynode/relay";
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { gatewayApp } from "../server/web";

export type GatewayOptions = {
  port: number;
  /** Where it listens. Behind a proxy on this computer that is only here. */
  host: string;
  /** Where the devices reach it: an address without a path. */
  url: string;
  /** Closed, only the first account can be made. */
  isOpen: boolean;
  /** Who asks is said by a proxy that is on another computer. */
  trustsProxy: boolean;
  /** The folder with its data. */
  home: string;
  /** The folder with the web app. In development it comes from Vite. */
  web: string | undefined;
};
/** What a socket is: see `Sockets` in packages/relay. A number: why there is none. */
type Data = { account: string; device: string; kind: string | number; heard: number };
type Socket = Bun.ServerWebSocket<Data>;

/** The page that MCP Apps run in: see `sandbox.ts` of the protocol. */
const SANDBOX = "/api/app";
const LOOPBACK = /^(::1|(::ffff:)?127\..*)$/;

/** The accounts, the list of devices and the relay, for whoever does not want them at veynode.com. */
export function serveGateway({ port, host, url, isOpen, trustsProxy, home, web }: GatewayOptions) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const database = openDatabase(join(home, "gateway.sqlite"));
  const db: Tables = {
    all: async <Row>(sql: string, ...values: (string | number | null)[]) => database.query(sql).all(...values) as Row[],
    run: async (sql, ...values) => database.query(sql).run(...values).changes,
  };
  const devices = new Devices(db);
  const hubs = new Map<string, { sockets: Set<Socket>; relay: Relay<Socket> }>();
  const hubOf = (account: string) => {
    let hub = hubs.get(account);
    if (!hub) {
      const sockets = new Set<Socket>();
      const relay = new Relay<Socket>({
        all: () => [...sockets],
        about: (socket) => ({
          ...{ kind: String(socket.data.kind), device: socket.data.device, heard: socket.data.heard },
          isOpen: socket.readyState === WebSocket.OPEN,
          waiting: socket.getBufferedAmount(),
        }),
      });
      hubs.set(account, (hub = { sockets, relay }));
    }
    return hub;
  };
  const relayOf = (account: string) => ({
    online: async () => hubs.get(account)?.relay.online() ?? [],
    changed: async () => {
      const relay = hubs.get(account)?.relay;
      relay?.changed(await devices.list(account, relay.online()));
    },
  });
  const accounts = new OwnAccounts({
    database,
    db,
    secret: secretIn(home),
    origin: url,
    signUp: isOpen ? "open" : "first",
    onReset: (email, link) => console.log(`A new password for ${email} is chosen here, within an hour: ${link}`),
    onDeleted: async (account) => {
      await devices.forget(account);
      await relayOf(account).changed();
    },
  });
  const gateway = new Gateway({ accounts, devices, relay: relayOf });

  const server = Bun.serve<Data>({
    hostname: host,
    port,
    maxRequestBodySize: 1024 * 1024,
    fetch: async (request, bun) => {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === RELAY) {
        const ask = await gateway.admits(searchParams);
        const kind = ask ? await hubOf(ask.account).relay.ask(ask) : RelayEnd.signedOut;
        const data = { account: ask?.account ?? "", device: ask?.from ?? "", kind, heard: Date.now() };
        return bun.upgrade(request, { data }) ? undefined : new Response("Not a WebSocket", { status: 426 });
      }
      if (pathname === SANDBOX && request.method === "GET") return sharedSandboxResponse(new URL(request.url));
      if (!pathname.startsWith("/api/"))
        return web === undefined ? new Response("Not found", { status: 404 }) : gatewayApp(web, pathname);
      const peer = bun.requestIP(request)?.address ?? "";
      const passedOn = trustsProxy || LOOPBACK.test(peer) ? request.headers.get("x-forwarded-for") : null;
      return await gateway.answer(request, pathname, passedOn?.split(",").at(-1)?.trim() || peer);
    },
    websocket: {
      maxPayloadLength: MOST_BYTES,
      backpressureLimit: 8 * MOST_BYTES,
      open: (socket) => {
        const { account, kind } = socket.data;
        // Not refused before: a browser does not tell its page why there is no connection.
        if (typeof kind === "number") return socket.close(kind);
        const { sockets, relay } = hubOf(account);
        sockets.add(socket);
        relay.opened(kind);
        // Only now, so that a device which was signed out in between is found too.
        void devices.list(account, relay.online()).then((now) => relay.changed(now, kind.startsWith("line:")));
      },
      message: (socket, message) => {
        socket.data.heard = Date.now();
        if (message === RELAY_PING) return void socket.send(RELAY_PONG);
        hubs.get(socket.data.account)?.relay.heard(socket, message);
      },
      close: (socket, why) => {
        const { account } = socket.data;
        const hub = hubs.get(account);
        if (!hub?.sockets.delete(socket)) return;
        const isNews = hub.relay.closed(socket, why);
        if (hub.sockets.size === 0) hubs.delete(account);
        else if (isNews) void relayOf(account).changed();
      },
    },
  });
  return {
    port: server.port!,
    stop: async () => {
      await server.stop(true);
      database.close();
    },
  };
}

function openDatabase(file: string): Database {
  const isNew = !existsSync(file);
  // Whoever reads it finds sessions and what opens the accounts' keys with a guessed password.
  if (isNew) writeFileSync(file, "", { mode: 0o600 });
  const database = new Database(file);
  database.run("PRAGMA journal_mode = WAL");
  database.run("PRAGMA foreign_keys = ON");
  if (isNew) database.transaction(() => database.run(ACCOUNT_TABLES + DEVICE_TABLES))();
  database.run(LOGIN_TABLE);
  return database;
}

/** Signs the sessions. */
function secretIn(home: string): string {
  const file = join(home, "gateway-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}
