import { type Letter, type Session, writeLetter } from "@veynode/protocol";

/** So many go to and fro between two chats before the person is asked whether they should go on. */
const MOST_ALONE = 10;

/** A chat with an agent, as another one can write to it. */
export type Correspondent = {
  session: Session;
  /** The chats it can write to, and that can write to it, unasked. */
  readonly linked: readonly string[];
  link(id: string): void;
  /** Those that wait to hear when it is done. */
  readonly askers: readonly string[];
  /** `asker`: one more of those. */
  receive(text: string, asker: string | undefined): void;
  /** Nobody waits for it any more, or not this one. */
  release(asker?: string): void;
};

/** What the chats of this computer write to each other. */
export class Letters {
  /** By pair: how many since the person last wrote in one of the two. */
  readonly #alone = new Map<string, number>();

  constructor(
    private readonly find: (id: string) => Correspondent | undefined,
    private readonly all: () => Correspondent[],
    private readonly nameOf: (agent: string) => string,
  ) {}

  areLinked(one: string, other: string): boolean {
    return this.find(one)?.linked.includes(other) ?? false;
  }

  link(one: string, other: string): void {
    this.#get(one).link(other);
    this.#get(other).link(one);
  }

  /** Whether they have written to each other for long, and nobody looked. */
  areAlone(one: string, other: string): boolean {
    return (this.#alone.get(pairOf(one, other)) ?? 0) >= MOST_ALONE;
  }

  /** The person wrote in this chat, or said that it is to go on. */
  personWrote(id: string): void {
    for (const pair of this.#alone.keys()) if (pair.split(" ").includes(id)) this.#alone.delete(pair);
  }

  /** `reports`: whoever writes hears when the other one is done. Not one that was asked itself: that would never end. */
  send(from: string, to: string, text: string, reports: boolean): void {
    const wants = reports && !this.#get(from).askers.includes(to);
    const pair = pairOf(from, to);
    this.#get(to).receive(this.letter("message", from, text), wants ? from : undefined);
    this.#alone.set(pair, (this.#alone.get(pair) ?? 0) + 1);
  }

  /** How many work for this one. */
  workingFor(id: string): number {
    return this.all().filter(({ askers }) => askers.includes(id)).length;
  }

  /** Tells those who wait for it how it stands. `isOver`: they do not wait any more. */
  report(from: Correspondent, kind: Letter["kind"], text: string, isOver: boolean): void {
    const { askers, session } = from;
    // Before they hear it: they may write back at once.
    if (isOver) from.release();
    for (const id of askers)
      try {
        this.find(id)?.receive(this.#write(kind, session, text), undefined);
      } catch (error) {
        console.warn(`The chat ${id} was not told of ${session.id}:`, error);
      }
  }

  /** The person has stopped this one: what it waits for is not to wake it. */
  forget(id: string): void {
    for (const one of this.all()) if (one.askers.includes(id)) one.release(id);
  }

  letter(kind: Letter["kind"], from: string, text: string): string {
    return this.#write(kind, this.#get(from).session, text);
  }

  #write(kind: Letter["kind"], { id, agent = "", title }: Session, text: string): string {
    return writeLetter({ kind, chat: id, from: [this.nameOf(agent), title].filter(Boolean).join(" · "), text });
  }

  #get(id: string): Correspondent {
    const chat = this.find(id);
    if (!chat) throw new Error("This chat does not exist any more");
    return chat;
  }
}

const pairOf = (one: string, other: string): string => [one, other].toSorted().join(" ");
