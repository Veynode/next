import type { AgentInfo } from "@veynode/protocol";

import { answerOf, find } from "../programs";
import { type AgentProgram, environment, isInTerminal, isTooOld, signInLineOf, updateOf } from "./agents";

/**
 * How an agent is on this computer now. Of its account only whether there is one: the rest stays here. `quick`: without
 * what it would have to be started for.
 */
export async function agentInfo(program: AgentProgram, quick = false): Promise<AgentInfo> {
  const { id, name, signIn, install } = program;
  if (program.installed?.() === false)
    return { id, name, signIn, installed: false, ...(install && { installs: true }) };
  if (quick) return { id, name, signIn, installed: true, inTerminal: isInTerminal(program) };
  const [version, signedIn] = await Promise.all([program.version?.(), isSignedIn(program)]);
  const signsIn = !program.isAdded && signInLineOf(program) !== undefined && { signsIn: true as const };
  const more = {
    ...signsIn,
    ...(updateOf(program) !== undefined && { updates: true as const }),
    ...(isTooOld(program, version) && { tooOld: true as const }),
  };
  return { id, name, signIn, ...more, installed: true, inTerminal: isInTerminal(program), version, signedIn };
}

/** Undefined when it does not say, also because something else went wrong. */
export async function isSignedIn({ cli, own, signInStatus }: AgentProgram): Promise<boolean | undefined> {
  const path = own?.() ?? (cli && find(cli));
  if (!signInStatus || !path) return undefined;
  const said = await answerOf([path, ...signInStatus.args], environment());
  if (!said) return undefined;
  if (signInStatus.signedOut.test(said.text)) return signInStatus.needed?.() === false ? undefined : false;
  return said.code === 0 ? true : undefined;
}
