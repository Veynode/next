import { LOCKED, type Method, type NodeMessage, type Params, type Results, speaksWith } from "@veynode/protocol";

import type { Here } from "./background";

type News = Extract<NodeMessage, { event: string }>;
/** Asks the node that runs on this computer, as a page of it does. `hear`: what it tells everybody until it answers. */
export type AskNode = <M extends Method>(
  method: M,
  params: Params<M>,
  hear?: (news: News) => void,
) => Promise<Results[M]>;

/**
 * Only once it was found there: whoever else listens on the port is not told the key. `isAnyVersion`: also one that this
 * program does not speak with otherwise, for what was never asked in other words.
 */
export const askNode =
  ({ port, origin, key }: Here, isAnyVersion = false): AskNode =>
  (method, params, hear) => {
    let socket: WebSocket;
    const open = (query = "") => {
      const headers = { origin, authorization: `Bearer ${key}` };
      return new WebSocket(`ws://127.0.0.1:${port}/link${query}`, { headers } as unknown as string[]);
    };
    return new Promise<never>((resolve, reject) => {
      const begin = (query?: string) => {
        socket = open(query);
        socket.onclose = ({ code }) => {
          // Versions up to 0.2.0-beta.27 look for it in the address only.
          if (code === LOCKED && query === undefined) begin(`?key=${key}`);
          else reject(new Error("Veynode has stopped"));
        };
        socket.onmessage = ({ data }: MessageEvent<string>) => {
          const message = JSON.parse(data) as NodeMessage;
          if ("event" in message) {
            if (message.event !== "hello") hear?.(message);
            else if (isAnyVersion || speaksWith(message)) socket.send(JSON.stringify({ id: 1, method, params }));
            else
              reject(
                new Error(
                  "Another version of Veynode runs here, which this one cannot speak with. Start this one: vn restart",
                ),
              );
          } else if ("error" in message) reject(new Error(message.error));
          else resolve(message.result as never);
        };
      };
      begin();
    }).finally(() => socket.close());
  };
