import type { DesktopApp, McpServerInfo, Params, Results, ScreenAnswer } from "@veynode/protocol";

/** What agents here can use there. `isOld`: it may have something else by now. */
export type Offers = { apps: DesktopApp[]; servers: string[]; isOld: boolean };

/** Another computer of the person's, as the agents of this one see it. */
export type OtherComputer = {
  id: string;
  /** What it is called, by the page too. No two have the same name (`distinctNames`). */
  name: string;
  /** The id of its Global, by which a page finds it. Undefined until it was asked something. */
  global: () => string | undefined;
  /** Asks it whether agents may use its apps: why not, in words that follow its name, or undefined when they may. */
  look: () => Promise<string | undefined>;
  /** What it said last that it has. Undefined until it did. */
  offers: () => Offers | undefined;
  /** Asks it for that, unless it was asked just now. Never fails, and does not wait long for the answer. */
  askOffers: () => Promise<void>;
  /** Has it do something with one of its apps for an agent here. */
  run: (params: Params<"computer_use/run">) => Promise<ScreenAnswer>;
  /** An agent here is done there. It is told only if it may still have something of one. */
  release: (params: Params<"computer_use/release">) => void;
  /** All its MCP servers, as the person has them there. This and what follows fails in words for whoever asked. */
  servers: () => Promise<McpServerInfo[]>;
  /** Opens the one with this id to agents on other computers. Only for a yes of the person's to just that. */
  openServer: (name: string, id: string | null) => Promise<void>;
  /** Asks something of one of them. */
  askServer: <M extends "server/tools" | "server/view" | "server/read" | "server/stay">(
    method: M,
    params: Params<M>,
  ) => Promise<Results[M]>;
  /** Has one run a tool. With `signal` it is given up there too. */
  callServer: (params: Omit<Params<"server/call">, "call">, signal?: AbortSignal) => Promise<Results["server/call"]>;
  /** The work of that session's agent is over for now. It is told only if it holds off its sleep for that. */
  rest: (sessionId: string) => void;
  /** The agent of that session has ended, and what a server there kept for it can go. */
  letGo: (sessionId: string) => void;
};

/** The one with this name. Undefined: this computer, `own`. */
export function computerCalled(
  name: string | undefined,
  own: string,
  others: OtherComputer[],
): OtherComputer | undefined {
  const wanted = name?.trim().toLowerCase();
  if (!wanted || wanted === own.toLowerCase()) return undefined;
  const found = others.find((one) => one.name.toLowerCase() === wanted);
  if (found) return found;
  throw new Error(`There is no computer called ${name}: ${[own, ...others.map((one) => one.name)].join(", ")}`);
}
