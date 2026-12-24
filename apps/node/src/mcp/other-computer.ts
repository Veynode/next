import type { Method, Params, Results } from "@veynode/protocol";

/** Another computer of the person's, as the agents of this one see it. */
export type OtherComputer = {
  id: string;
  /** What it is called. No two have the same name here. */
  name: string;
  /** The same as the person has it: two may be called so. */
  said: string;
  /** Asks it whether agents may use its apps: why not, in words that follow its name, or undefined when they may. */
  look: () => Promise<string | undefined>;
  ask: <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>;
  /** The same for what it needs to know only if it still has something of an agent here. */
  tell: <M extends Method>(method: M, params: Params<M>) => void;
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
