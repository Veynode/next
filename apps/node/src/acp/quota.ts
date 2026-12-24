import type { ClientContext } from "@agentclientprotocol/sdk";
import { methods, type QuotaMeter, type QuotaPool } from "@agentclientprotocol/sdk/unstable";
import type { QuotaLimit } from "@veynode/protocol";

import type { AgentConnection } from "./connection";

type Connected = { agent: Pick<ClientContext, "request">; capabilities: AgentConnection["capabilities"] };

/** What is left of the account the agent runs on, or null when it does not tell. No model is asked for this. */
export async function readQuota({ agent, capabilities }: Connected): Promise<QuotaLimit[] | null> {
  // Still a proposal in ACP, so not among the types of its capabilities.
  if (!(capabilities as { quota?: unknown }).quota) return null;
  const { pools } = await agent.request<{ pools: QuotaPool[] }>(methods.agent.quota.status, {});
  return limitsOf(pools);
}

/** One line for each meter that says something. A pool nobody can use, such as extra usage that is off, has none. */
export function limitsOf(pools: QuotaPool[]): QuotaLimit[] {
  // The meters of the plan itself, which is the first, say enough, unless another pool has several of them too.
  const isAlone = pools.filter(({ label, meters }) => label && meters.length > 1).length < 2;
  return pools.flatMap(({ label, state, meters }, i) => {
    if (state === "unavailable") return [];
    return meters.flatMap((meter): QuotaLimit[] => {
      const measure = measureOf(meter);
      if (!measure) return [];
      const resetsAt = Date.parse(meter.resetsAt ?? "");
      return [
        {
          name: nameOf(meter.label, i === 0 && isAlone ? undefined : label, meters.length) || label || "Limit",
          ...measure,
          ...(!Number.isNaN(resetsAt) && { resetsAt }),
          ...(meter.status === "exceeded" && { reached: true as const }),
        },
      ];
    });
  });
}

/** A pool with one meter is known by its own name. The meter is first: where there is no room the end is left out. */
const nameOf = (meter: string | null | undefined, pool: string | null | undefined, meters: number) =>
  pool && meter && meters > 1 ? `${meter}, ${pool}` : pool || meter;

function measureOf({ usedPercent, used, limit, remaining, unit }: QuotaMeter) {
  if (usedPercent != null) return { percent: usedPercent };
  if (used != null && limit) return { percent: (used / limit) * 100 };
  const amount = remaining ?? used;
  if (amount == null) return undefined;
  return {
    amount: { value: amount, is: remaining == null ? ("used" as const) : ("left" as const), ...(unit && { unit }) },
  };
}
