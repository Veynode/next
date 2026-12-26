import type { CallToolResult } from "@modelcontextprotocol/client";
import type { Allowed, DesktopApp } from "@veynode/protocol";
import { z } from "zod";

import type { AgentBrowser } from "../bench/web/agent-browser";
import { appPageTool, type OpenApps } from "./app-page-tool";
import { type Computer, heldBy, LOOK_MS, type OwnUser, PATIENCE_MS, STOPPED } from "./computer";
import { computerTools, secretField } from "./computer-tools";
import { Allowances } from "./allowances";
import { ANSWER_MS, Consent } from "./consent";
import { computerCalled, type OtherComputer } from "./other-computer";
import { LIST_REMOTE_TOOLS } from "./remote-tools";
import type { SecretPlaces } from "./secret";
import { define, type OwnTool } from "./tool";

export const LIST_COMPUTERS = "computer_list";

/** Agents give up a call after a minute. Nothing may be done for it after that. */
const CALL_MS = 55_000;

/** What it is stands once, in `computer_list`. */
const COMPUTER = { type: "string" };

type Options = {
  own: Computer;
  /** What this one is called. */
  name: () => string;
  others: () => OtherComputer[];
  /** The apps there are on this one. */
  apps?: () => DesktopApp[];
  /** For the apps of this one that are web pages. */
  browser?: AgentBrowser | undefined;
  /** Why an agent here has to leave every screen alone now, if it has to: as for `own`. */
  held: (acts: boolean) => string | undefined;
  /** How long an agent waits for a screen. */
  patience?: number;
  /** What the person allows that session on another computer is another now. */
  onAllowed?: (sessionId: string) => void;
};

/**
 * The screens of all the person's computers, for the agents of this one. What an agent does on another computer is done
 * there, by the rules and settings of that one (`for-others.ts`). What the person has to allow first they are asked here,
 * in the chat with the agent, for each computer by itself.
 */
export class Screens {
  readonly #options: Options;
  /** What the person lets the agent of a session do on each other computer that it has used, by both ids. */
  readonly #abroad = new Map<string, Map<string, Consent>>();

  readonly #openApps: OpenApps = new Map();

  constructor(options: Options) {
    this.#options = options;
  }

  /**
   * Whether agents get the tools. Another computer is reason enough: whether it lets them use its apps now only it knows,
   * and `computer_list` says so.
   */
  get isOffered(): boolean {
    return this.#options.own.isOffered || this.#options.others().length > 0;
  }

  /** What the person can name: whether this one lets agents use its apps, these, and the others. */
  get named(): { own: boolean; apps: DesktopApp[]; others: OtherComputer[] } {
    const own = this.#options.own.isOffered;
    return {
      own,
      apps: own ? (this.#options.apps?.() ?? []) : [],
      others: this.#options.others(),
    };
  }

  /**
   * The names and the others are asked for at each call: an agent has its tools for as long as it runs. `onUse`: it has
   * done something on a screen, and not only looked. Without a computer it is this one.
   */
  tools(user: OwnUser, onUse: (there?: OtherComputer) => void = () => {}): OwnTool[] {
    const { own, name, others, browser } = this.#options;
    const isAlone = others().length === 0;
    const list = define({
      name: LIST_COMPUTERS,
      title: "List computers",
      description:
        "The person's computers. The other computer_* tools use this one, or another one with its name as `computer`: " +
        "when the person speaks of it, or what they want is there. A ref is good only where it is from.",
      reads: true,
      input: z.object({}),
      run: async () => {
        const lines = others().map(async (one) => {
          const why = await one.look();
          return `${one.name}${why === undefined ? "" : ` (${why})`}`;
        });
        const why = own.isThere ? "does not let agents use its apps" : "has no apps that agents can use";
        return [
          `${name()} (this one${own.isOffered ? "" : `, which ${why}`})`,
          ...(await Promise.all(lines)),
          `The other computer_* tools take the name of one as \`computer\`. Look with ${LIST_REMOTE_TOOLS} first whether a tool there does it.`,
        ].join("\n");
      },
    });
    const tools = computerTools(own, user).map(({ tool, run }): OwnTool => {
      const { inputSchema } = tool;
      return {
        tool: isAlone
          ? tool
          : { ...tool, inputSchema: { ...inputSchema, properties: { ...inputSchema.properties, computer: COMPUTER } } },
        // Also while there is no other one: an agent may remember one that has gone, and would do it here instead.
        run: async ({ computer, ...args }) => {
          if (computer !== undefined && typeof computer !== "string") throw new Error("`computer` is a name");
          const there = computerCalled(computer, name(), others());
          const acts = tool.annotations?.readOnlyHint !== true;
          const said = await (there ? this.#runThere(there, user, { name: tool.name, args, acts }) : run(args));
          if (acts) onUse(there);
          return said;
        },
      };
    });
    if (browser && own.isOffered) {
      const { tool, run } = appPageTool(own, user, browser, this.#openApps);
      tools.push({ tool, run: async (args) => (onUse(), await run(args)) });
    }
    return isAlone ? tools : [list, ...tools];
  }

  /** Finds a field for a secret. Only on this computer: what the person gives goes to no other. */
  fieldFor(user: OwnUser): SecretPlaces["field"] {
    const { own } = this.#options;
    return own.isOffered ? (ref) => secretField(own, user, ref) : undefined;
  }

  /** The session's turn is over. */
  release(sessionId: string): void {
    this.#options.own.release(sessionId);
    for (const [id, consent] of this.#abroad.get(sessionId) ?? []) {
      consent.release();
      this.#tell(id, sessionId, false);
    }
  }

  /** The person wants it to end, on every computer. */
  stop(sessionId: string): void {
    this.#options.own.stop(sessionId);
    const used = [...(this.#abroad.get(sessionId)?.keys() ?? [])];
    this.#abroad.delete(sessionId);
    for (const id of used) this.#tell(id, sessionId, true);
    if (used.length > 0) this.#options.onAllowed?.(sessionId);
  }

  /** What the person always allows the agent of a session, on each computer by itself, until it is stopped. */
  allowedIn(sessionId: string): Allowed[] {
    return this.#consentsOf(sessionId).flatMap(([at, { allowed }]) =>
      allowed.map((one) => ({ ...one, id: `${at} ${one.id}` })),
    );
  }

  /** Takes back one of these. */
  disallow(sessionId: string, id: string): void {
    for (const [at, consent] of this.#consentsOf(sessionId))
      if (id.startsWith(`${at} `)) consent.takeBack(id.slice(at.length + 1));
  }

  #consentsOf(sessionId: string): [at: string, Consent][] {
    const all: [at: string, Consent][] = [];
    const own = this.#options.own.consentOf(sessionId);
    if (own) all.push(["here", own]);
    for (const [id, consent] of this.#abroad.get(sessionId) ?? []) all.push([`on ${id}`, consent]);
    return all;
  }

  #tell(id: string, sessionId: string, stopped: boolean): void {
    this.#options
      .others()
      .find((one) => one.id === id)
      ?.release({ sessionId, stopped });
  }

  async #runThere(
    { id, name, look, run }: OtherComputer,
    { sessionId, pointer, ask: askPerson, isBypassed = () => false }: OwnUser,
    tool: { name: string; args: Record<string, unknown>; acts: boolean },
  ): Promise<CallToolResult["content"]> {
    const began = Date.now();
    const abroad = this.#abroad.get(sessionId) ?? new Map<string, Consent>();
    this.#abroad.set(sessionId, abroad);
    const onAllowed = () => this.#options.onAllowed?.(sessionId);
    const consent = abroad.get(id) ?? new Consent(new Allowances(onAllowed));
    abroad.set(id, consent);
    consent.isBypassed = isBypassed;
    const isStopped = () => this.#abroad.get(sessionId)?.get(id) !== consent;
    const why = await look();
    if (why !== undefined) throw new Error(`${name} ${why}`);
    const { patience = PATIENCE_MS } = this.#options;
    const untilFree = () => Math.min(Date.now() + patience, began + CALL_MS);
    /** Allowed for this call alone. */
    const once: string[] = [];
    let until = untilFree();
    for (;;) {
      if (isStopped()) throw new Error(STOPPED);
      // The person may have taken something back while it waited.
      const allowed = [...consent.ids, ...once];
      const said = await run({
        ...{ sessionId, at: name, tool: tool.name, args: tool.args, allowed },
        pointer: { name: pointer.name, color: pointer.color, id: pointer.id, icon: pointer.icon },
        // A page there may show what the person does or is asked here.
        held: this.#options.held(tool.acts),
      });
      if ("content" in said) {
        if (!said.isError) return said.content;
        throw new Error(said.content.map((part) => (part.type === "text" ? part.text : "")).join("\n"));
      }
      if ("stopped" in said && !isStopped()) {
        abroad.delete(id);
        onAllowed();
      }
      if ("stopped" in said || isStopped()) throw new Error(STOPPED);
      if ("held" in said) {
        if (Date.now() >= until) {
          for (const one of once) consent.keep(one);
          throw new Error(heldBy(said.held));
        }
        await Bun.sleep(LOOK_MS);
      } else {
        if (allowed.includes(said.needs.id)) throw new Error(`${name} did not take the person's answer`);
        // Before the first space is the process there (`#run` in `for-others.ts`): what was allowed to one before has ended.
        const its = said.needs.id.split(" ", 1)[0]!;
        for (const one of consent.allowed) if (!one.id.startsWith(`${its} `)) consent.takeBack(one.id);
        // What it has waited for already counts: the agent has to hear in time that nobody has answered.
        // An older one does not say what nobody is asked for then. It is all that has no question of its own each time.
        const need = { ...said.needs, ...(said.needs.once !== "always" && { bypassed: true as const }) };
        await consent.get(askPerson, need, Math.max(began + ANSWER_MS - Date.now(), 0));
        if (!consent.has(said.needs.id)) once.push(said.needs.id);
        until = untilFree();
      }
    }
  }
}
