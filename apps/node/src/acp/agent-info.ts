import type { AgentInfo } from "@veynode/protocol";

import { answerOf } from "../programs";
import { type AgentProgram, environmentOf, isInTerminal } from "./agents";

/** How an agent is on this computer now. Of its account only whether there is one: the rest stays here. */
export async function agentInfo(program: AgentProgram): Promise<AgentInfo> {
  const { id, name, signIn } = program;
  if (program.installed?.() === false) return { id, name, signIn, installed: false };
  const [version, signedIn] = await Promise.all([program.version?.(), isSignedIn(program)]);
  return { id, name, signIn, installed: true, inTerminal: isInTerminal(program), version, signedIn };
}

/** Undefined when it does not say, also because something else went wrong. */
async function isSignedIn(program: AgentProgram): Promise<boolean | undefined> {
  const { command, signInStatus } = program;
  if (!signInStatus) return undefined;
  const said = await answerOf([...command(), ...signInStatus.args], environmentOf(program));
  if (!said) return undefined;
  if (signInStatus.signedOut.test(said.text)) return signInStatus.needed?.() === false ? undefined : false;
  return said.code === 0 ? true : undefined;
}
