import type { AnyMessage, Stream } from "@agentclientprotocol/sdk";
import type { QuotaStatusResponse } from "@agentclientprotocol/sdk/unstable";

/**
 * What an agent can do, but does not say over ACP: its bridge says it there in its place, so that nothing above the
 * connection has to know which agent it is.
 */
export type Bridge = {
  /** Answers `quota/status`. */
  quota?: () => Promise<QuotaStatusResponse>;
};

const FAILED = -32603;

/** The agent's messages, with what its bridge adds. What the agent has come to do itself is left to it. */
export function bridged({ writable, readable }: Stream, { quota }: Bridge): Stream {
  if (!quota) return { writable, readable };
  let opening: unknown;
  let isOurs = false;
  let tell: (message: AnyMessage) => void = () => {};
  const answer = async (id: string | number | null) => {
    const said = await quota().then(
      (result) => ({ result }),
      (error: unknown) => ({
        error: { code: FAILED, message: error instanceof Error ? error.message : String(error) },
      }),
    );
    tell({ jsonrpc: "2.0", id, ...said });
  };
  const asked = new TransformStream<AnyMessage, AnyMessage>({
    transform(message, controller) {
      if ("method" in message && "id" in message) {
        if (message.method === "initialize") opening = message.id;
        if (isOurs && message.method === "quota/status") return void answer(message.id);
      }
      controller.enqueue(message);
    },
  });
  const told = new TransformStream<AnyMessage, AnyMessage>({
    start(controller) {
      tell = (message) => {
        try {
          controller.enqueue(message);
        } catch {
          // The agent has ended meanwhile, and nobody waits for it.
        }
      };
    },
    transform(message, controller) {
      if (opening === undefined || !("result" in message) || message.id !== opening) return controller.enqueue(message);
      opening = undefined;
      const result = message.result as { agentCapabilities?: { quota?: unknown } };
      isOurs = !result.agentCapabilities?.quota;
      const agentCapabilities = { ...result.agentCapabilities, ...(isOurs && { quota: {} }) };
      controller.enqueue({ ...message, result: { ...result, agentCapabilities } });
    },
  });
  // Whoever writes or reads here hears of an error too.
  asked.readable.pipeTo(writable).catch(() => {});
  return { writable: asked.writable, readable: readable.pipeThrough(told) };
}
