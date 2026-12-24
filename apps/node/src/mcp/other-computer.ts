import type { Params, ScreenAnswer } from "@veynode/protocol";

/** Another computer of the person's, as the agents of this one see it. */
export type OtherComputer = {
  id: string;
  /** What it is called. No two have the same name here. */
  name: string;
  /** The same as the person has it: two may be called so. */
  said: string;
  /** The id of its Global, by which a page finds it. Undefined until it was asked something. */
  global: () => string | undefined;
  /** Asks it whether agents may use its apps: why not, in words that follow its name, or undefined when they may. */
  look: () => Promise<string | undefined>;
  /** Has it do something with one of its apps for an agent here. */
  run: (params: Params<"computer_use/run">) => Promise<ScreenAnswer>;
  /** An agent here is done there. It is told only if it may still have something of one. */
  release: (params: Params<"computer_use/release">) => void;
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
