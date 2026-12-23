import type { Method, NodeMessage, Params, Results } from "@veynode/protocol";

import { runningNode } from "../store/link-key";

type News = Extract<NodeMessage, { event: string }>;
/** Asks the node that runs on this computer, as a page of it does. `hear`: what it tells everybody until it answers. */
export type AskNode = <M extends Method>(
  method: M,
  params: Params<M>,
  hear?: (news: News) => void,
) => Promise<Results[M]>;

export async function askNode(port: number, origin: string, key: string): Promise<AskNode> {
  const gone = "Veynode does not run here for your account. Start it with vn first";
  if ((await runningNode(port, origin, key)) === undefined) throw new Error(gone);
  return (method, params, hear) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/link?key=${key}`, {
      headers: { origin },
    } as unknown as string[]);
    return new Promise<never>((resolve, reject) => {
      socket.onclose = () => reject(new Error(gone));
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
}

/** `vn login`: the code comes by mail. */
export async function login(ask: AskNode): Promise<string> {
  const said = (question: string) => {
    const answer = prompt(question)?.trim();
    if (!answer) throw new Error("Not signed in");
    return answer;
  };
  const email = said("Email:");
  await ask("account/code", { email });
  await ask("account/sign_in", { email, code: said("Code from the mail:") });
  return `Signed in as ${email}`;
}
