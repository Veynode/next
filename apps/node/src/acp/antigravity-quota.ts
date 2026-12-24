import type { QuotaMeter, QuotaPool, QuotaStatusResponse } from "@agentclientprotocol/sdk/unstable";

import { answerOf } from "../programs";

/** Its `usage` command is there since this one. What the ones before have can spend a prompt, or open a browser. */
const SINCE = "1.5.22";
/** It takes some five seconds, and a page that shows it asks each minute. */
const KEPT_MS = 180_000;
const ANSWER_MS = 30_000;

type Bucket = {
  id: string;
  name?: string;
  window?: string;
  remaining_fraction?: number;
  reset_time?: string;
  /** It is not measured. */
  disabled?: boolean;
};
type Usage = {
  status: string;
  error?: string;
  command?: { name: string; data?: { groups?: { name: string; buckets?: Bucket[] }[] } };
};
type Program = {
  path: () => string | null;
  version: () => Promise<string | undefined>;
  env: () => NodeJS.Dict<string>;
};

/** Antigravity does not say over ACP what is left of its account, but its own program does. No model is asked. */
export function antigravityQuota({ path, version, env }: Program): () => Promise<QuotaStatusResponse> {
  let last: { at: number; answer: Promise<QuotaStatusResponse> } | undefined;
  const read = async (): Promise<QuotaStatusResponse> => {
    const [program, has] = [path(), await version()];
    if (!program || !has || Bun.semver.order(has, SINCE) < 0) return { pools: [] };
    const said = await answerOf(
      [program, "usage", "--output-format", "json"],
      { ...env(), AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
      ANSWER_MS,
      // It can start the person's MCP servers, and leaves them behind.
      { alone: true },
    );
    if (!said) throw new Error("Antigravity did not say what is left of its account");
    return { pools: poolsOf(said.text) };
  };
  return () => {
    if (last && Date.now() - last.at < KEPT_MS) return last.answer;
    const mine = { at: Date.now(), answer: read() };
    last = mine;
    mine.answer.catch(() => {
      if (last === mine) last = undefined;
    });
    return mine.answer;
  };
}

/** What `agy usage` prints, as ACP has it. There may be other lines around it. */
export function poolsOf(printed: string): QuotaPool[] {
  const line = printed.split("\n").find((one) => one.trimStart().startsWith("{"));
  const { status, error, command } = (line ? JSON.parse(line) : {}) as Partial<Usage>;
  const groups = command?.name === "usage" ? command.data?.groups : undefined;
  if (status !== "SUCCESS" || !groups) throw new Error(error || "Antigravity did not say what is left of its account");
  return groups.map(({ name, buckets = [] }) => ({
    poolId: name,
    label: name,
    meters: buckets.flatMap((bucket) => (bucket.disabled ? [] : (meterOf(bucket) ?? []))),
  }));
}

const WINDOWS: Record<string, string> = { "5h": "PT5H", weekly: "P7D" };

function meterOf({ id, name, window = "", remaining_fraction: left, reset_time }: Bucket): QuotaMeter | undefined {
  if (left === undefined) return undefined;
  // One that is not to reset says the year 1970.
  const resetsAt = Date.parse(reset_time ?? "") > 0 ? reset_time : undefined;
  return {
    meterId: id,
    // It is said here how much is used.
    label: name?.replace(/ Remaining$/, "") ?? null,
    usedPercent: Math.round((1 - left) * 1000) / 10,
    ...(WINDOWS[window] && { window: WINDOWS[window] }),
    ...(resetsAt && { resetsAt }),
    ...(left <= 0 && { status: "exceeded" }),
  };
}
