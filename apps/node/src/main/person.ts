import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/** Whoever sits at the terminal. */
export type Person = { ask(question: string, isHidden?: boolean): Promise<string> };

/** Undefined where nobody can answer, as in a script. */
export const person = (): Person | undefined => (process.stdin.isTTY && process.stdout.isTTY ? { ask } : undefined);

export const isYes = (said: string): boolean => /^y(es)?$/i.test(said.trim());

/** Empty: they only pressed Enter, or Ctrl+D. Ctrl+C ends the program. */
function ask(question: string, isHidden = false): Promise<string> {
  const { stdin, stdout } = process;
  const nowhere = new Writable({ write: (_, __, done) => done() });
  // Before the question: from here until `close` the terminal itself shows nothing of what is typed.
  const lines = createInterface({ input: stdin, output: isHidden ? nowhere : stdout, terminal: true });
  return new Promise((resolve) => {
    let said: string | undefined;
    lines.on("line", (line) => {
      said = line;
      lines.close();
    });
    lines.on("close", () => {
      // The Enter after a line that shows is shown too.
      if (isHidden || said === undefined) stdout.write("\n");
      resolve(said ?? "");
    });
    lines.on("SIGINT", () => {
      lines.close();
      process.exit(130);
    });
    if (isHidden) return void stdout.write(question);
    lines.setPrompt(question);
    lines.prompt();
  });
}
