import type { SessionModeState, SessionUpdate, ToolCallUpdate } from "@agentclientprotocol/sdk";
import {
  type AvailableCommand,
  type Command,
  type ContentBlock,
  type SessionConfigOption,
  type SessionState,
  withoutPicture,
} from "@veynode/protocol";

/** How a session is, with the commands as its agent says them. A page gets it as `toldState` has it. */
export type State = Omit<SessionState, "commands"> & { commands: AvailableCommand[] };

/** One setting of an agent, and what it is set to. */
export type Setting = readonly [id: string, value: string | boolean];

/** The model it is set to: how much context there is depends on it. */
export const modelOf = ({ config }: Pick<SessionState, "config">) =>
  config.find(({ category }) => category === "model")?.currentValue;

/** The model chosen last in another chat, as a setting of this one. Undefined when it is not offered any more. */
export function sameModel(config: SessionConfigOption[], last: string | undefined): Setting | undefined {
  const model = config.find(({ category }) => category === "model");
  if (model?.type !== "select" || last === undefined) return undefined;
  const values = model.options.flatMap((option) => ("options" in option ? option.options : [option]));
  return values.some(({ value }) => value === last) ? [model.id, last] : undefined;
}

/** The models an agent offers in its settings. */
export function modelsIn(config: SessionConfigOption[]): { id: string; name: string }[] {
  const model = config.find(({ category }) => category === "model");
  if (model?.type !== "select") return [];
  const all = model.options.flatMap((option) => ("options" in option ? option.options : [option]));
  return all.map(({ value, name }) => ({ id: value, name }));
}

/** The settings with the models of `offered`, unless the one that is chosen is not among them. */
export function withModels(config: SessionConfigOption[], offered: SessionConfigOption | undefined) {
  if (offered?.type !== "select") return config;
  const values = offered.options.flatMap((option) => ("options" in option ? option.options : [option]));
  return config.map((option) =>
    option.type === "select" && option.id === offered.id && values.some(({ value }) => value === option.currentValue)
      ? { ...option, options: offered.options }
      : option,
  );
}

/** Older agents have modes instead of settings. They are shown as the setting they are. */
export const MODE = "mode";

export function configOf(answer: {
  configOptions?: SessionConfigOption[] | null;
  modes?: SessionModeState | null;
}): SessionConfigOption[] {
  if (answer.configOptions?.length) return answer.configOptions;
  if (!answer.modes) return [];
  return [
    {
      id: MODE,
      name: "Mode",
      category: "mode",
      type: "select",
      currentValue: answer.modes.currentModeId,
      options: answer.modes.availableModes.map(({ id, name, description }) => ({
        value: id,
        name,
        description: description ?? null,
      })),
    },
  ];
}

/** The mode in which Veynode says yes for the person (`bypassIn` of an agent). Claude Code calls its own the same. */
export const BYPASS = "bypassPermissions";

/** The modes in which an agent asks for nothing: that one, and Codex's own. */
const ASKING_NOTHING: unknown[] = [BYPASS, "agent-full-access"];

export const isBypassed = (config: SessionConfigOption[]): boolean =>
  config.some(({ category, currentValue }) => category === "mode" && ASKING_NOTHING.includes(currentValue));

/**
 * The settings with that mode after the agent's own, which knows nothing of it and is in its mode `behind` meanwhile.
 * `isOn`: the person has chosen it. An agent that goes to another mode by itself ends it.
 */
export function withBypass(config: SessionConfigOption[], behind: string, isOn: boolean): SessionConfigOption[] {
  return config.map((option) => {
    if (option.category !== "mode" || option.type !== "select") return option;
    const own = option.options
      .flatMap((one) => ("options" in one ? one.options : [one]))
      .filter(({ value }) => value !== BYPASS);
    if (!own.some(({ value }) => value === behind)) return option;
    const now = option.currentValue === BYPASS ? behind : option.currentValue;
    return {
      ...option,
      currentValue: isOn && now === behind ? BYPASS : now,
      options: [
        ...own,
        {
          value: BYPASS,
          name: "Bypass permissions",
          description: "Approve everything without asking, also what cannot be undone.",
        },
      ],
    };
  });
}

/** What the agents call the mode in which they change nothing by themselves. */
const ONLY_READING = ["read-only", "plan"];

/**
 * For Claude Code in a side chat, in place of what its plan mode says to do. Else it writes a plan about any question and
 * asks for a yes to it, which nobody can give there. The tool for that stays: without it the agent would have others than
 * its parent, and might read all that was said before anew.
 */
export const ONLY_ANSWERS = {
  options: {
    planModeInstructions:
      "This is a side chat beside the work, for a question of the person's. Answer it in the conversation, after reading " +
      "what you need. Make no plan: write no plan file, do not call ExitPlanMode, and do not offer to begin the work. " +
      "When the question is answered, end your turn.",
  },
};

/** The same for a run of a scheduled task that is not to change anything. */
export const ONLY_TELLS = {
  options: {
    planModeInstructions:
      "This is a task that only reads. Do it, and say what came of it in the conversation. Make no plan: write no plan " +
      "file, do not call ExitPlanMode, and do not offer to begin any work. When it is done, end your turn.",
  },
};

/** What the agents call the mode in which they ask before they change something. */
const ASKING_FIRST = ["default", "read-only"];

const modesOf = (config: SessionConfigOption[]) => {
  const mode = config.find(({ category }) => category === "mode");
  if (mode?.type !== "select") return undefined;
  const values = mode.options.flatMap((option) => ("options" in option ? option.options : [option]));
  return { mode, values: values.map(({ value }) => value) };
};

/** The setting in which it asks first. Null: it has modes, but none of them is that. Undefined: it has none at all. */
export function askingFirst(config: SessionConfigOption[]): Setting | null | undefined {
  const { mode, values = [] } = modesOf(config) ?? {};
  const value = ASKING_FIRST.find((name) => values.includes(name));
  return mode && (value === undefined ? null : [mode.id, value]);
}

/** The setting in which it asks for nothing, where it has one. */
export function askingNothing(config: SessionConfigOption[]): Setting | undefined {
  const { mode, values = [] } = modesOf(config) ?? {};
  return mode && values.includes(BYPASS) ? [mode.id, BYPASS] : undefined;
}

/** Why an agent has no side chats. */
export const readsNever = (agent: string) => new Error(`${agent} has no mode that only reads, which a side chat needs`);

/** The setting that keeps it to reading. Undefined for an agent that has none. */
export function onlyReading(config: SessionConfigOption[]): { id: string; value: string; isSet: boolean } | undefined {
  const { mode, values = [] } = modesOf(config) ?? {};
  const value = ONLY_READING.find((name) => values.includes(name));
  return !mode || value === undefined ? undefined : { id: mode.id, value, isSet: mode.currentValue === value };
}

/**
 * The updates that say how the session is now, as a change to its state. The others are its history:
 * for them this is undefined.
 */
export function stateChange(update: SessionUpdate, now: State): Partial<State> | undefined {
  switch (update.sessionUpdate) {
    case "available_commands_update":
      return { commands: update.availableCommands };
    case "config_option_update":
      return { config: update.configOptions };
    case "current_mode_update":
      return {
        config: now.config.map((option) =>
          option.category === "mode" && option.type === "select"
            ? { ...option, currentValue: update.currentModeId }
            : option,
        ),
      };
    case "usage_update":
      return { usage: { used: update.used, size: update.size } };
    default:
      return undefined;
  }
}

/** An App in the conversation does it, and not the agent. */
export const isOfApp = ({ _meta }: ToolCallUpdate): boolean =>
  (_meta?.veynode as { app?: unknown } | undefined)?.app !== undefined;

/** Claude's adapter says of what a subagent does to which call it belongs. */
export const isOfSubagent = ({ _meta }: SessionUpdate): boolean =>
  typeof (_meta?.claudeCode as { parentToolUseId?: unknown } | undefined)?.parentToolUseId === "string";

/**
 * Claude's adapter repeats every tool's result under `_meta`, an edited file with all its text. What it
 * says besides stays; an update that said nothing else is undefined.
 */
export function withoutRepeats(update: SessionUpdate): SessionUpdate | undefined {
  const claude = update._meta?.claudeCode;
  if (!claude || typeof claude !== "object" || !("toolResponse" in claude)) return update;
  const { toolResponse: _, ...rest } = claude;
  const trimmed = { ...update, _meta: { ...update._meta, claudeCode: rest } };
  const said = Object.keys(trimmed).filter((key) => !["sessionUpdate", "toolCallId", "_meta"].includes(key));
  return said.length > 0 || Object.keys(trimmed._meta).length > 1 ? trimmed : undefined;
}

/** A page shows one line of it, and looks for words in all of it. */
const MOST_DESCRIPTION = 400;

/** What a page gets of it: the larger pictures of the prompts that wait by their names, and of a command what it shows. */
export function toldState(state: State): SessionState;
export function toldState(state: Partial<State>): Partial<SessionState>;
export function toldState({ commands, queue, later, ...state }: Partial<State>): Partial<SessionState> {
  return {
    ...state,
    ...(commands && { commands: commands.map(toldCommand) }),
    ...(queue && { queue: queue.map(withoutItsPictures) }),
    ...(later && { later: later.map(withoutItsPictures) }),
  };
}

const withoutItsPictures = <T extends { content: ContentBlock[] }>(prompt: T): T => ({
  ...prompt,
  content: prompt.content.map(withoutPicture),
});

/**
 * An agent has its skills among its commands. Claude Code and Codex mark them, each in its way, for whoever knows the
 * extension of ACP that the node asks for. The others do not say.
 */
function toldCommand({ name, description, _meta }: AvailableCommand): Command {
  const { air } = (_meta?.jetbrains ?? {}) as { air?: { kind?: unknown; skillPath?: unknown } };
  const isSkill = air?.kind === "skill" || air?.skillPath !== undefined;
  return { name, description: description.slice(0, MOST_DESCRIPTION), ...(isSkill && { isSkill }) };
}
