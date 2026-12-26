import type { Notice, NoticesLet } from "@veynode/protocol";

import { answerOf } from "../programs";

/** So long who has asked waits for the person's answer. macOS goes on asking. */
const ASK_MS = 2 * 60_000;

export type NoticeProgram = {
  /** On a Mac: what scripts/build-notices.ts makes, where it stays. */
  program: string;
  /** What a press on one runs, with the notice as one more word. Without it a press does nothing. */
  command?: string[] | undefined;
};

/** The notifications of this computer itself, for the window of `vn desktop`, also while that is closed. */
export class SystemNotices {
  #asking: Promise<NoticesLet> | undefined;

  /** `other`: shows one where there is no program for it. */
  constructor(
    private readonly mac: NoticeProgram | undefined,
    private readonly other: (notice: Notice) => Promise<void>,
  ) {}

  /** Whether the system lets Veynode show some. Only a Mac says that. */
  async status(): Promise<NoticesLet> {
    return this.mac ? letBy(await answerOf([this.mac.program, "status"], process.env)) : "allowed";
  }

  /** Has the system ask the person, if it has not yet. */
  async ask(): Promise<NoticesLet> {
    if (!this.mac) return "allowed";
    const { program } = this.mac;
    this.#asking ??= answered(program).finally(() => (this.#asking = undefined));
    let late: Timer | undefined;
    const isLate = new Promise<NoticesLet>((resolve) => (late = setTimeout(resolve, ASK_MS, "unasked")));
    return await Promise.race([this.#asking, isLate]).finally(() => clearTimeout(late));
  }

  async show(notice: Notice): Promise<void> {
    if (!this.mac) return await this.other(notice);
    const { program, command } = this.mac;
    const { title, body, sessionId, task } = notice;
    const what = { id: task ?? sessionId, title, body, command: command ? [...command, JSON.stringify(notice)] : [] };
    const said = await answerOf([program, "show"], process.env, undefined, { input: JSON.stringify(what) });
    if (letBy(said) !== "allowed") throw new Error("macOS does not let Veynode show it");
  }
}

/** Not `answerOf`: that ends what takes long, and macOS would take that for a no. */
async function answered(program: string): Promise<NoticesLet> {
  const child = Bun.spawn([program, "ask"], { stdin: "ignore", stdout: "pipe", stderr: "ignore", detached: true });
  child.unref();
  return letBy({ out: await new Response(child.stdout).text() });
}

function letBy(said: { out: string } | undefined): NoticesLet {
  const word = said?.out.trim();
  if (word === "allowed" || word === "denied" || word === "unasked") return word;
  throw new Error("macOS does not say whether Veynode may show notifications");
}
