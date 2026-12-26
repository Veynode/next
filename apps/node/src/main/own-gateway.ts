import { readGateway } from "@veynode/link";
import { currentGateway, GATEWAY } from "@veynode/protocol";
import { rmSync } from "node:fs";
import { join } from "node:path";

import { readJson, replaceFile } from "../store/json-file";
import { type Options, Usage } from "./arguments";
import { isTaken } from "./background";
import type { GatewayOptions } from "./gateway";

type Settings = Omit<GatewayOptions, "home" | "web">;
/** Without a `url` only this computer reaches it. */
type Kept = Omit<Settings, "url"> & { url?: string };

const usual: Kept = { port: 11480, host: "127.0.0.1", isOpen: true, trustsProxy: false };
const fileIn = (home: string) => join(home, "gateway.json");

/** The gateway that runs with this Veynode, if the person wants one. */
export function ownGateway(home: string): Settings | undefined {
  const kept = readJson<Kept>(fileIn(home));
  return kept && { url: `http://127.0.0.1:${kept.port}`, ...kept };
}

export function gatewayWords({ url, port }: Settings): string {
  const here = `http://127.0.0.1:${port}`;
  const reach =
    url === here
      ? "Only this computer reaches it: for others put it behind https, and say where with --gateway-url"
      : `That address has to lead to ${here}`;
  return `Your gateway: ${url}\n${reach}\nMake your account there in a browser, then run: vn login`;
}

/** Where the account is for whoever says nothing else. */
export function usualGateway(home: string, env = process.env): string {
  return env.VEYNODE_ACCOUNT_URL
    ? currentGateway(readGateway(env.VEYNODE_ACCOUNT_URL))
    : (ownGateway(home)?.url ?? GATEWAY);
}

/**
 * Keeps what `vn start` was told of a gateway, so that a restart, an update and the next login need not be told again.
 * What was not named stays as it was. It answers whether anything is another now.
 */
export async function keepGateway(home: string, options: Options, env = process.env): Promise<boolean> {
  const { gateway, "no-gateway": none, "gateway-port": port, "gateway-url": url } = options;
  if (!gateway && (port ?? url) !== undefined) throw new Usage("--gateway-port and --gateway-url need --gateway");
  if (gateway && none) throw new Usage("Either --gateway or --no-gateway");
  const before = readJson<Kept>(fileIn(home));
  if (none) rmSync(fileIn(home), { force: true });
  if (!gateway) return none === true && before !== undefined;
  const next: Kept = {
    ...(before ?? usual),
    ...(port !== undefined && { port: portOf(port) }),
    ...(url !== undefined && { url: originOf(url) }),
    ...(env.VEYNODE_ACCOUNT_HOST && { host: env.VEYNODE_ACCOUNT_HOST }),
    ...(env.VEYNODE_ACCOUNT_OPEN_SIGNUP && { isOpen: env.VEYNODE_ACCOUNT_OPEN_SIGNUP !== "0" }),
    ...(env.VEYNODE_ACCOUNT_TRUST_PROXY && { trustsProxy: env.VEYNODE_ACCOUNT_TRUST_PROXY !== "0" }),
  };
  if (Bun.deepEquals(before, next)) return false;
  // Before one that runs is ended for it. On the port it had until now it may still be there itself.
  if (next.port !== before?.port && (await isTaken(next.port, next.host))) throw new Error(portTaken(next.port));
  replaceFile(fileIn(home), `${JSON.stringify(next, null, 2)}\n`);
  return true;
}

export const portTaken = (port: number) =>
  `Port ${port} is taken by another program. Choose another one for the gateway: vn start --gateway --gateway-port N`;

/** An address that was typed after an option. */
export function addressOf(text: string): string {
  try {
    return readGateway(text);
  } catch (error) {
    throw new Usage((error as Error).message);
  }
}

function portOf(text: string): number {
  const port = Number(text);
  if (!/^\d+$/.test(text) || port < 1 || port > 65535) throw new Usage(`--gateway-port ${text} is no port`);
  return port;
}

/** The web app of a gateway of one's own is at `/`. */
function originOf(text: string): string {
  const url = addressOf(text);
  if (new URL(url).origin !== url)
    throw new Usage("--gateway-url needs an address without a path, such as https://gateway.example.com");
  return url;
}
