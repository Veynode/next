import { expect, test } from "bun:test";
import type { McpServerInfo, StoreApp } from "@veynode/protocol";

import { Consent } from "./consent";
import { marketplaceTools } from "./marketplace-tools";
import { runTool } from "./tool";

const about = { by: "Ann", website: "https://dice.example", hasPicture: false };
const APPS: StoreApp[] = [
  { ...about, id: "dice", name: "Dice", what: "Rolls dice.", npm: "@ann/dice", args: ["--stdio"] },
  { ...about, id: "maps", name: "Maps", what: "Draws maps.", url: "https://maps.example/mcp" },
];

function setup(servers: Partial<McpServerInfo>[] = [], answer = "once") {
  const [did, asked]: [string[], string[]] = [[], []];
  let now = servers as McpServerInfo[];
  const tools = marketplaceTools({
    market: {
      apps: () => Promise.resolve(APPS),
      servers: () => now,
      version: () => Promise.resolve({ installed: "1", newest: "2" }),
      update: (name) => Promise.resolve(did.push(`update ${name}`)),
      remove: (name) => void did.push(`remove ${name}`),
      logo: () => Promise.resolve(null),
    },
    mustBeFree: (name) => {
      if (now.some((one) => one.name === name)) throw new Error(`There is already a server called ${name}`);
    },
    offer: (name, config) => void did.push(`offer ${name} ${JSON.stringify(config)}`),
    consent: new Consent(),
    ask: (title) => {
      asked.push(title);
      if (answer === "changes") now = [{ ...now[0]!, target: "another" }];
      return Promise.resolve(answer === "changes" ? "once" : answer);
    },
  });
  const call = async (name: string, args = {}) => {
    const { content, isError = false } = await runTool(tools, name, args);
    return { text: content[0]?.type === "text" ? content[0].text : "", isError };
  };
  return { call, did, asked };
}

test("an App is found by its words, and offered as the Marketplace installs it", async () => {
  const { call, did } = setup();
  expect((await call("install_app", { app: "ann rolls" })).text).toBe("Which of these:\nDice (dice): Rolls dice.");
  expect(did).toEqual([]);
  await call("install_app", { app: "dice" });
  await call("install_app", { app: "Maps" });
  expect(did).toEqual([
    'offer Dice {"command":"npx -y @ann/dice@latest --stdio","env":{}}',
    'offer Maps {"url":"https://maps.example/mcp","headers":{}}',
  ]);
});

test("one that is here under another name gets its newer version, after a yes", async () => {
  const here = { name: "my dice", target: "npx -y @ann/dice@latest", status: "ready" as const };
  const { call, did, asked } = setup([here]);
  await call("install_app", { app: "dice" });
  expect([asked, did]).toEqual([["Update my dice"], ["update my dice"]]);
  const off = setup([{ ...here, switchedOff: true }]);
  expect((await off.call("install_app", { app: "dice" })).text).toContain("switched off");
  expect(off.did).toEqual([]);
});

test("removes only the server that the person was asked about", async () => {
  const here = { name: "dice", id: "1", target: "node /dice.js" };
  for (const answer of ["no", "changes"]) {
    const { call, did } = setup([here], answer);
    expect((await call("remove_server", { name: "dice" })).isError).toBe(true);
    expect(did).toEqual([]);
  }
  const { call, did } = setup([here]);
  await call("remove_server", { name: "dice" });
  expect(did).toEqual(["remove dice"]);
});
