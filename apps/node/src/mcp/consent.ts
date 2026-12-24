import type { PermissionOption } from "@veynode/protocol";

/** Asks the person in the conversation: the option they chose, or undefined when nobody answered. */
export type Ask = (title: string, text: string, options: PermissionOption[]) => Promise<string | undefined>;
/** `all`: the id of what "always" allows, when that is more than this. `once`: it can be allowed for this time only. `always`: and for no longer than that. `yes`: what the button says that allows it once. */
export type Need = { id: string; title: string; text: string; once: boolean | "always"; all?: string; yes?: string };

/** Agents give up a call after a minute. They are told before that, so that they know how it stands. */
export const ANSWER_MS = 45_000;
const DECLINED = "The person did not allow this. Do not ask again, go on without it";
/** They wrote the next prompt instead, or stopped the turn: that is no answer to it. */
const CLOSED = "The question was closed before the person answered it. Go by what they say now";

type Answer = "allowed" | "declined" | "closed";

/** What the person lets the agent of one chat do. */
export class Consent {
  readonly #allowed = new Set<string>();
  readonly #declined = new Set<string>();
  /** Allowed for one time, by an answer that came when no call waited for it any more. */
  readonly #kept = new Set<string>();
  readonly #asking = new Map<string, { answer: Promise<Answer>; waiting: number }>();
  /** How many turns of the chat are over. */
  turns = 0;

  /** What is allowed in this chat, and not only once, by its ids. */
  get allowed(): string[] {
    return [...this.#allowed];
  }

  /** Whether it is allowed in this chat, and not only once. */
  has(id: string): boolean {
    return this.#allowed.has(id);
  }

  /** Passes when the person allows it, now or before. Calls beside each other wait for the same answer. */
  async get(ask: Ask, { id, title, text, once, all, yes }: Need, ms = ANSWER_MS): Promise<void> {
    if (all !== undefined && this.#allowed.has(all)) return;
    if (this.#allowed.has(id) || this.#kept.delete(id)) return;
    if (this.#declined.has(id)) throw new Error(DECLINED);
    const asked =
      this.#asking.get(id) ??
      this.#ask(ask, { id, title, text, once, ...(all !== undefined && { all }), ...(yes !== undefined && { yes }) });
    asked.waiting++;
    let timer: Timer | undefined;
    const late = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), ms);
    });
    const answer = await Promise.race([asked.answer, late]).finally(() => clearTimeout(timer));
    asked.waiting--;
    if (answer === undefined)
      throw new Error(
        "The person has not answered yet. Do the same again: it waits for the answer to the same question",
      );
    if (answer !== "allowed") throw new Error(answer === "declined" ? DECLINED : CLOSED);
  }

  #ask(
    ask: Ask,
    { id, title, text, once, all = id, yes = "Allow" }: Need,
  ): { answer: Promise<Answer>; waiting: number } {
    const answer = ask(title, text, [
      ...(once ? [{ optionId: "once", name: yes, kind: "allow_once" as const }] : []),
      ...(once === "always"
        ? []
        : [
            {
              optionId: "always",
              name: once ? "Always in this chat" : "Allow in this chat",
              kind: "allow_always" as const,
            },
          ]),
      { optionId: "no", name: "Decline", kind: "reject_once" },
    ])
      .then((chosen): Answer => {
        if (chosen === undefined) return "closed";
        const isAllowed = chosen === "once" || (chosen === "always" && once !== "always");
        if (!isAllowed) this.#declined.add(id);
        else if (chosen === "always") this.#allowed.add(all);
        else if (asked.waiting === 0) this.#kept.add(id);
        return isAllowed ? "allowed" : "declined";
      })
      .finally(() => this.#asking.delete(id));
    const asked = { answer, waiting: 0 };
    this.#asking.set(id, asked);
    return asked;
  }

  /** What was allowed for one time was not done: it still holds for the next call. */
  keep(id: string): void {
    this.#kept.add(id);
  }

  /** The turn is over: what was declined may be asked for again. */
  release(): void {
    this.turns++;
    this.#declined.clear();
    this.#kept.clear();
  }

  /** Nothing is allowed any more. */
  revoke(): void {
    this.#allowed.clear();
    this.release();
  }
}
