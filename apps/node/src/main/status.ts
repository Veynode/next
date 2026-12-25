import { version } from "../../package.json";
import { AccountStore } from "../store/account-store";
import { find, type Here, logOf, notRunning, older, startsByItself } from "./background";
import { ownGateway } from "./own-gateway";

/** What a release was built from (scripts/release.ts). The build puts it in here. */
const COMMIT = process.env.VEYNODE_BUILD_COMMIT;

/** Whether Veynode runs, and with what. The account is what this computer knows, so nobody else is asked. */
export async function status(here: Here, isJson: boolean): Promise<{ text: string; isRunning: boolean }> {
  const { origin, home } = here;
  const running = await find(here);
  const now = new AccountStore(home).now();
  const controlled = now?.certificate.claims.controlled === true;
  const own = ownGateway(home);
  const log = logOf(home);
  const byItself = startsByItself(here);
  const isRunning = running !== undefined;
  // One that runs since before an update was built from another.
  const commit = running && running.version !== version ? undefined : COMMIT;
  if (isJson) {
    const said = {
      running: isRunning,
      ...running,
      ...(commit && { commit }),
      page: origin,
      account: now ? { email: now.email, gateway: now.gateway, controlled } : null,
      gateway: own ? { url: own.url, port: own.port } : null,
      ...{ data: home, log, startsByItself: byItself },
    };
    return { text: JSON.stringify(said, null, 2), isRunning };
  }
  const lines = [
    ...(running ? [["Page", `${origin} (vn open)`]] : []),
    [
      "Account",
      now ? `${now.email} at ${now.gateway}${controlled ? ", only controlled" : ""}` : "not in an account (vn login)",
    ],
    ...(own ? [["Gateway", `${own.url}, which runs here on port ${own.port}`]] : []),
    ...(commit ? [["Built", `from https://github.com/Veynode/veynode/commit/${commit}`]] : []),
    ["Data", home],
    ["Log", log],
    ["Start", byItself ? "by itself when you log in" : "by hand, with vn"],
  ];
  const first = running
    ? `Veynode ${running.version} runs${running.pid === undefined ? "" : ` (pid ${running.pid})`}${older(running)}`
    : await notRunning(here);
  return { text: [first, ...lines.map(([name, is]) => `  ${name!.padEnd(9)}${is}`)].join("\n"), isRunning };
}
