import type { NodeMessage } from "@veynode/protocol";

import { runningNode } from "../store/link-key";

/** `vn join <code>`: asks the node that runs on this computer. For one without a screen. */
export async function join(port: number, origin: string, key: string, code: string): Promise<string> {
  const gone = "Veynode does not run here for your account. Start it with vn first";
  if ((await runningNode(port, origin, key)) === undefined) throw new Error(gone);
  const socket = new WebSocket(`ws://127.0.0.1:${port}/link?key=${key}`, {
    headers: { origin },
  } as unknown as string[]);
  return await new Promise<string>((resolve, reject) => {
    socket.onclose = () => reject(new Error(gone));
    socket.onmessage = ({ data }: MessageEvent<string>) => {
      const message = JSON.parse(data) as NodeMessage;
      if ("event" in message) {
        if (message.event === "hello")
          socket.send(JSON.stringify({ id: 1, method: "computer/join", params: { code } }));
      } else if ("error" in message) reject(new Error(message.error));
      else resolve((message.result as { name: string }).name);
    };
  }).finally(() => socket.close());
}
