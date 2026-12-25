import { createInterface } from "node:readline";

/** Whoever sits at the terminal. */
export type Person = { ask(question: string): Promise<string> };

/** Undefined where nobody can answer, as in a script. */
export const person = (): Person | undefined => (process.stdin.isTTY && process.stdout.isTTY ? { ask } : undefined);

const isYes = (said: string): boolean => /^y(es)?$/i.test(said.trim());

/** Whoever does not know `[y/N]` would take a question for a program that hangs: so it says that it waits, and for what. */
export const agrees = async (person: Person, question: string): Promise<boolean> =>
  isYes(await person.ask(`\n${question}\nWaiting for you: type y and press Enter for yes, or only Enter for no: `));

/** Empty: they only pressed Enter, or Ctrl+D. Ctrl+C ends the program. */
function ask(question: string): Promise<string> {
  const { stdin, stdout } = process;
  const lines = createInterface({ input: stdin, output: stdout, terminal: true });
  return new Promise((resolve) => {
    let said: string | undefined;
    lines.on("line", (line) => {
      said = line;
      lines.close();
    });
    lines.on("close", () => {
      // The Enter after a line that shows is shown too.
      if (said === undefined) stdout.write("\n");
      resolve(said ?? "");
    });
    lines.on("SIGINT", () => {
      lines.close();
      process.exit(130);
    });
    // Only the last line is drawn again while they type.
    const start = question.lastIndexOf("\n") + 1;
    stdout.write(question.slice(0, start));
    lines.setPrompt(question.slice(start));
    lines.prompt();
  });
}
