import type { Allowed, AskCard, PermissionOption } from "@veynode/protocol";

import { Allowances } from "./allowances";

/**
 * Asks the person in the conversation: the option they chose, or undefined when nobody answered. `signal`: the question
 * is not open any more. `does`: what a yes does at once. It fails when that does. `card`: how it looks.
 */
export type Ask = (
  title: string,
  text: string,
  options: PermissionOption[],
  signal?: AbortSignal,
  does?: () => Promise<void>,
  card?: AskCard,
) => Promise<string | undefined>;
/**
 * `always`: what "always" allows, when that is more than this or needs other words where the person can take it back.
 * `once`: it can be allowed for this time only. `"always"`: and for no longer than that. `yes`: what the button says
 * that allows it once, and `longer` the other. `single`: that is for one call, and not for all that wait beside each
 * other, and of those with the same `always` one is asked about at a time. `no`: what a no is for, when that is more
 * than this. `about`: without it, an app of a computer. `bypassed`: nobody is asked while the person lets the agent do all without a question.
 * `card`: it is about something of Veynode's own. With one, `always` is not offered.
 * `does`: what a yes does at once, also when no call waits for it any more. It is then done, and nothing is kept for the next.
 */
export type Need = {
  id: string;
  title: string;
  text: string;
  once: boolean | "always";
  always?: Pick<Allowed, "id" | "title" | "site" | "isYours" | "server">;
  yes?: string;
  longer?: string;
  single?: true;
  no?: string;
  about?: Allowed["about"];
  bypassed?: true;
  card?: AskCard;
  does?: () => Promise<void>;
};

/** Agents give up a call after a minute. They are told before that, so that they know how it stands. */
export const ANSWER_MS = 45_000;
export const DECLINED = "The person did not allow this. Do not ask again, go on without it";
/** They have not seen this one. */
const DECLINED_BEFORE =
  "The person has just declined the same with something else in it, so they were not asked about this. Go on without it, or ask them in the chat";
/** The yes was given, and its `does` goes on. */
const BEING_DONE = "The person has allowed this, and it is being done. Do the same again to hear what came of it";
/** They wrote the next prompt instead, or stopped the turn: that is no answer to it. */
const CLOSED = "The question was closed before the person answered it. Go by what they say now";

type Answer = "allowed" | "declined" | "closed";
/** `id`: of the need that the person sees. `isDoing`: they said yes, and what that does is not over. */
type Asked = { id: string; answer: Promise<Answer>; waiting: number; isDoing: boolean; close: () => void };

/** What there is only one open question about. */
const oneOf = ({ id, single, always }: Need): string => (single && always ? always.id : id);

/** What the person lets the agent of one chat do. */
export class Consent {
  readonly #allowances: Allowances;
  /** What a no is for, and the need that it was said to. */
  readonly #declined = new Map<string, string>();
  /** Allowed for one time, by an answer that no call has taken yet. */
  readonly #kept = new Set<string>();
  readonly #asking = new Map<string, Asked>();
  /** Not asked for, as the person has chosen that. It holds for as long as they do. */
  readonly #bypassed = new Set<string>();
  /** Whether they have chosen that now. */
  isBypassed: () => boolean = () => false;
  /** How many turns of the chat are over. */
  turns = 0;

  constructor(allowances = new Allowances()) {
    this.#allowances = allowances;
  }

  /** What is allowed in this chat, and not only once. */
  get allowed(): Allowed[] {
    return this.#allowances.all;
  }

  /** By its ids, with what nobody is asked for now. */
  get ids(): string[] {
    return [...this.allowed.map(({ id }) => id), ...(this.isBypassed() ? this.#bypassed : [])];
  }

  /** Whether it is allowed in this chat, and not only once. */
  has(id: string): boolean {
    return this.#allowances.has(id) || (this.isBypassed() && this.#bypassed.has(id));
  }

  /** Whether a no to this holds. */
  hasDeclined(id: string): boolean {
    return this.#declined.has(id);
  }

  /**
   * Passes when the person allows it, now or before. Calls beside each other wait for the same answer. `signal`: the
   * agent has given the call up, and an answer is not for that one any more.
   */
  async get(ask: Ask, need: Need, ms = ANSWER_MS, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    const { id, always } = need;
    if (always && this.has(always.id)) return;
    if (this.#allowances.has(id) || this.#kept.delete(id)) return;
    if (need.bypassed && this.isBypassed()) return void this.#bypassed.add(id);
    const declined = this.#declined.get(need.no ?? id);
    if (declined !== undefined) throw new Error(declined === id ? DECLINED : DECLINED_BEFORE);
    let asked = this.#asking.get(oneOf(need));
    // The agent has given that one up, and wants something else by now: an answer to it would be for nothing.
    if (asked && asked.id !== id && asked.waiting === 0) {
      asked.close();
      asked = undefined;
    }
    asked ??= this.#ask(ask, need);
    asked.waiting++;
    const until = Date.now() + ms;
    const late = Promise.withResolvers<undefined>();
    const timer = setTimeout(() => late.resolve(undefined), ms);
    const giveUp = () => late.reject(signal?.reason);
    signal?.addEventListener("abort", giveUp, { once: true });
    const answer = await Promise.race([asked.answer, late.promise]).finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", giveUp);
      asked.waiting--;
    });
    const isIt = asked.id === id;
    if (answer === undefined && isIt && asked.isDoing) throw new Error(BEING_DONE);
    if (answer === undefined)
      throw new Error(
        isIt
          ? "The person has not answered yet. Do the same again: it waits for the answer to the same question"
          : "The person has another question to answer before this one. Do the same again",
      );
    if (answer === "closed") throw new Error(CLOSED);
    if (isIt && answer === "declined") throw new Error(DECLINED);
    // The first of them takes it, and the next one asks again.
    if (need.single || !isIt) await this.get(ask, need, Math.max(until - Date.now(), 0), signal);
  }

  #ask(ask: Ask, need: Need): Asked {
    const { id, title, text, once, always = { id, title }, yes = "Allow", about = "computer", single, does } = need;
    const { longer = once ? "Always in this chat" : "Allow in this chat", no = id } = need;
    const closing = new AbortController();
    const options: PermissionOption[] = [
      ...(once ? [{ optionId: "once", name: yes, kind: "allow_once" as const }] : []),
      ...(once === "always" ? [] : [{ optionId: "always", name: longer, kind: "allow_always" as const }]),
      { optionId: "no", name: "Decline", kind: "reject_once" },
    ];
    const doIt = async () => {
      asked.isDoing = true;
      await does?.();
    };
    const answer = ask(title, text, options, closing.signal, does && doIt, need.card)
      .then((chosen): Answer => {
        if (chosen === undefined) return "closed";
        const isAllowed = chosen === "once" || (chosen === "always" && once !== "always");
        if (!isAllowed) this.#declined.set(no, id);
        else if (chosen === "always") this.#allowances.allow({ ...always, about });
        else if (!does && (asked.waiting === 0 || single)) this.#kept.add(id);
        return isAllowed ? "allowed" : "declined";
      })
      .finally(() => this.#asking.get(oneOf(need)) === asked && this.#asking.delete(oneOf(need)));
    // Maybe nobody waits for it any more.
    answer.catch(() => {});
    const asked: Asked = { id, answer, waiting: 0, isDoing: false, close: () => closing.abort() };
    this.#asking.set(oneOf(need), asked);
    return asked;
  }

  /** What was allowed for one time was not done: it still holds for the next call. */
  keep(id: string): void {
    this.#kept.add(id);
  }

  /** What they allow in this chat with an answer to something else. */
  allow(allowed: Allowed): void {
    this.#allowances.allow(allowed);
  }

  /** It needs no answer any more. */
  close(id: string): void {
    this.#asking.get(id)?.close();
  }

  /** The person has said something new: what they declined before that may be asked for again. */
  forgive(): void {
    this.#declined.clear();
  }

  /** The turn is over: what was declined may be asked for again. */
  release(): void {
    this.turns++;
    this.#declined.clear();
    this.#kept.clear();
  }

  /** The person is asked again for this, whatever they said before. */
  takeBack(id: string): void {
    this.#kept.delete(id);
    this.#allowances.takeBack(id);
  }

  /** Nothing is allowed any more. */
  revoke(): void {
    for (const { id } of this.allowed) this.takeBack(id);
    this.#bypassed.clear();
    this.release();
  }
}
