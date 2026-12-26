import type { AuthMethod } from "@agentclientprotocol/sdk";
import { expect, test } from "bun:test";

import { commandIn, waysOf } from "./sign-in-ways";

const START = ["agent", "acp"];
const nowhere = () => undefined;
const seen = (methods: object[], words = "", find: (name: string) => string[] | undefined = nowhere) =>
  waysOf(methods as AuthMethod[], words, START, find).map(({ id, place, variables, command }) => {
    return { id, place, keys: variables?.map(({ name }) => name), command: command?.command };
  });
const way = (id: string, place: "terminal" | "browser" | "key", more = {}) => ({
  id,
  place,
  keys: undefined,
  command: undefined,
  ...more,
});

test("a way is one in a terminal, in the browser, or with a key, as the agent says", () => {
  const methods = [
    { id: "t", name: "Setup", type: "terminal", args: ["--setup"] },
    { id: "b", name: "Log in with Google" },
    {
      id: "k",
      name: "Provider",
      type: "env_var",
      vars: [{ name: "THE_PROVIDER", secret: false }, { name: "THE_KEY" }],
    },
  ];
  expect(seen(methods)).toEqual([
    way("b", "browser"),
    way("t", "terminal", { command: ["agent", "acp", "--setup"] }),
    way("k", "key", { keys: ["THE_PROVIDER", "THE_KEY"] }),
  ]);
});

test("a key that an agent only speaks of is asked for by the name it has there, or by that of the way", () => {
  const description = "Uses the key set in the FACTORY_API_KEY environment variable.";
  expect(seen([{ id: "with-key", name: "Factory API Key", description }])).toEqual([
    way("with-key", "key", { keys: ["FACTORY_API_KEY"] }),
  ]);
  expect(seen([{ id: "gemini-api-key", name: "Gemini API key" }])).toEqual([
    way("gemini-api-key", "key", { keys: ["GEMINI_API_KEY"] }),
  ]);
});

test("one that is said twice is there once, but not two regions with the same variable", () => {
  const vars = [{ name: "Z_AI_API_KEY" }];
  const old = { id: "z-ai-api-key", name: "Z.AI API key" };
  const [one, two] = ["one", "two"].map((id) => ({ id, name: id, type: "env_var", vars }));
  expect(seen([old, one!, two!]).map(({ id }) => id)).toEqual(["one", "two"]);
});

test("what an agent only says in words is a way too", () => {
  const find = (name: string) => (name === "pool" ? ["/its/pool"] : undefined);
  expect(seen([], "Run `pool login` in a terminal, or set POOL_TOKEN.", find)).toEqual([
    way("veynode.terminal", "terminal", { command: ["/its/pool", "login"] }),
    way("veynode.key", "key", { keys: ["POOL_TOKEN"] }),
  ]);
  // Its program is not here, and nothing says what the key is called.
  expect(seen([], "Run `glab auth login`.", find)).toEqual([way("veynode.key", "key", { keys: [] })]);
});

test("a way that does nothing but say what to run is that in a terminal", () => {
  const method = { id: "login", name: "Login", description: "Run `kilo auth login` in the terminal" };
  const find = () => ["node", "/its/kilo"];
  expect(seen([method], "", find)).toEqual([
    way("login", "terminal", { command: ["node", "/its/kilo", "auth", "login"] }),
  ]);
});

test("only a command that signs in is one, and nothing for a shell", () => {
  expect(commandIn("Install it with `npm install -g it`, then run `it auth login`.")).toEqual(["it", "auth", "login"]);
  expect(commandIn("Run `npm install -g it`")).toBeUndefined();
  expect(commandIn("Run `it login; rm -rf x` or `it login $(x)`")).toBeUndefined();
});

test("the easiest way is the first, and one that only speaks of what is not here the last", () => {
  const methods = [
    { id: "words", name: "Login", description: "Run `gone login` first" },
    { id: "key", name: "API key" },
    { id: "vertex", name: "Vertex", description: "Set the environment variables of your project" },
    { id: "account", name: "Log in" },
  ];
  expect(seen(methods).map(({ id }) => id)).toEqual(["account", "key", "words", "vertex"]);
});
