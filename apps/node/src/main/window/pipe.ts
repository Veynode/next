import { Socket } from "node:net";

export type Command = {
  id: number;
  method: string;
  params: Record<string, unknown>;
  sessionId?: string;
};

/** The node that has started this program: its commands come as the file 3, and what it is told goes to the file 4. */
export class Pipe {
  readonly #to = new Socket({ fd: 4, readable: false, writable: true });

  /** `answer` has the result of a command, or throws. `onEnd`: the node is gone. */
  constructor(answer: (command: Command) => unknown, onEnd: () => void) {
    // It is gone as well when nothing can be said to it.
    this.#to.on("error", onEnd);
    const from = new Socket({ fd: 3, readable: true, writable: false });
    let parts: Buffer[] = [];
    from.on("data", (chunk: Buffer) => {
      let start = 0;
      for (let end = chunk.indexOf(0); end >= 0; end = chunk.indexOf(0, start)) {
        const text = Buffer.concat([...parts, chunk.subarray(start, end)]).toString();
        parts = [];
        start = end + 1;
        void this.#take(JSON.parse(text) as Command, answer);
      }
      parts.push(chunk.subarray(start));
    });
    from.on("close", onEnd);
    from.on("error", onEnd);
  }

  tell(method: string, params: object, sessionId?: string): void {
    this.#say({ method, params, sessionId });
  }

  async #take(command: Command, answer: (command: Command) => unknown): Promise<void> {
    const { id, sessionId } = command;
    try {
      this.#say({ id, sessionId, result: (await answer(command)) ?? {} });
    } catch (error) {
      this.#say({ id, sessionId, error: { message: error instanceof Error ? error.message : String(error) } });
    }
  }

  #say(message: object): void {
    this.#to.write(`${JSON.stringify(message)}\0`);
  }
}
