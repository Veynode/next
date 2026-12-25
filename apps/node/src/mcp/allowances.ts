import type { Allowed, SessionEntry, SessionEvent } from "@veynode/protocol";

/** The log of a chat, for what is to hold there also after a restart. */
type Kept = {
  events: (...types: SessionEvent["type"][]) => Iterable<SessionEvent>;
  log: (entry: SessionEntry) => void;
};

/** What the person has allowed in a chat until they take it back. Without `kept` it ends with the node. */
export class Allowances {
  readonly #onChange: () => void;
  readonly #kept: Kept | undefined;
  /** By its ids. A log is read when somebody first asks. */
  #known: Map<string, Allowed> | undefined;

  constructor(onChange: () => void = () => {}, kept?: Kept) {
    this.#onChange = onChange;
    this.#kept = kept;
  }

  get #now(): Map<string, Allowed> {
    return (this.#known ??= this.#kept ? allowedIn(this.#kept) : new Map());
  }

  /** Whether somebody has asked for it. */
  get isKnown(): boolean {
    return this.#known !== undefined;
  }

  get all(): Allowed[] {
    return [...this.#now.values()];
  }

  has(id: string): boolean {
    return this.#now.has(id);
  }

  allow(allowed: Allowed): void {
    if (this.has(allowed.id)) return;
    this.#now.set(allowed.id, allowed);
    this.#kept?.log({ type: "allow", allowed });
    this.#onChange();
  }

  /** From now on the person is asked again. */
  takeBack(id: string): void {
    if (!this.#now.delete(id)) return;
    this.#kept?.log({ type: "disallow", id });
    this.#onChange();
  }
}

/** The id of server is in it, as another one may get its name. One from before servers had ids has none. */
export const idOfTool = (server: { name: string; id: string | undefined }, tool: string): string =>
  JSON.stringify([server.name, tool, ...(server.id === undefined ? [] : [server.id])]);

/** Whether that is what `idOfTool` made for a tool of this server. */
export function isOfServer(id: string, server: { name: string; id: string | undefined }): boolean {
  const [name, , of] = JSON.parse(id) as [string, string, string?];
  return name === server.name && of === server.id;
}

function allowedIn({ events }: Kept): Map<string, Allowed> {
  const all = new Map(before(events).map((one) => [one.id, one]));
  for (const event of events("allow", "disallow"))
    if (event.type === "allow") all.set(event.allowed.id, event.allowed);
    else if (event.type === "disallow") all.delete(event.id);
  return all;
}

/** What Apps were allowed before there was an entry for it: only the question and its answer say so. */
function before(events: Kept["events"]): Allowed[] {
  const apps = new Map<string, { title: string; server: string }>();
  for (const event of events("app")) if (event.type === "app") apps.set(event.app.id, event.app);
  if (apps.size === 0) return [];
  const asked = new Map<string, Allowed>();
  const allowed: Allowed[] = [];
  for (const event of events("permission", "answer"))
    if (event.type === "permission") {
      const { title, _meta } = event.toolCall;
      const { app: appId = "", tool } = (_meta?.veynode ?? {}) as { app?: string; tool?: string };
      const app = apps.get(appId);
      if (!app || tool === undefined) continue;
      const id = idOfTool({ name: app.server, id: undefined }, tool);
      const called = title?.startsWith(`${app.title}: `) ? title.slice(app.title.length + 2) : tool;
      asked.set(event.requestId, { id, title: called, about: "app", server: app.server });
    } else if (event.type === "answer" && event.answer.kind === "option" && event.answer.optionId === "always") {
      const one = asked.get(event.requestId);
      if (one) allowed.push(one);
    }
  return allowed;
}
