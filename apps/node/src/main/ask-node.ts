import type { Method, NodeMessage, Params, Results } from "@veynode/protocol";

import type { Here } from "./background";

type News = Extract<NodeMessage, { event: string }>;
/** Asks the node that runs on this computer, as a page of it does. `hear`: what it tells everybody until it answers. */
export type AskNode = <M extends Method>(
  method: M,
  params: Params<M>,
  hear?: (news: News) => void,
) => Promise<Results[M]>;

/** Only once it was found there: whoever else listens on the port is not told the key. */
export const askNode =
  ({ port, origin, key }: Here): AskNode =>
  (method, params, hear) => {
    const headers = { origin } as Record<string, string>;
    const socket = new WebSocket(`ws://127.0.0.1:${port}/link?key=${key}`, { headers } as unknown as string[]);
    return new Promise<never>((resolve, reject) => {
      socket.onclose = () => reject(new Error("Veynode has stopped"));
      socket.onmessage = ({ data }: MessageEvent<string>) => {
        const message = JSON.parse(data) as NodeMessage;
        if ("event" in message) {
          if (message.event === "hello") socket.send(JSON.stringify({ id: 1, method, params }));
          else hear?.(message);
        } else if ("error" in message) reject(new Error(message.error));
        else resolve(message.result as never);
      };
    }).finally(() => socket.close());
  };
