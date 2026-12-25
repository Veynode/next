/** What macOS asks the person to allow before a program can do this. */
export const COMPUTER_PERMISSIONS = ["accessibility", "screen_recording"] as const;
export type ComputerPermission = (typeof COMPUTER_PERMISSIONS)[number];

/**
 * An agent that sees and controls the apps of this computer, for a session of this computer or of another one of the
 * person's. `others`: the sessions that do so at the same time, each in apps of its own. `missing`: it wanted to and could
 * not, for the person has not given these permissions.
 */
export type ComputerUse = { sessionId: string; others?: string[]; missing?: ComputerPermission[] };

export type ComputerUseStatus = {
  /** Whether Veynode has what it takes on this kind of computer. */
  available: boolean;
  /** Those the person has not given yet. */
  missing: ComputerPermission[];
  /** On a Mac the program they are given to, a path: Veynode's own for this, or the one that started Veynode, such as a terminal. */
  program?: string | undefined;
};

/**
 * Full Disk Access of macOS, for the agents and terminals. `program`: the one it is given to, a path. `restart`: it was
 * given, and Veynode has it once it starts again.
 */
export type DiskAccess = { program: string; state: "missing" | "restart" | "allowed" };

/**
 * What came of a computer_* tool, for an agent on another computer. `needs`: nothing yet, for the person has to allow this
 * first. They are asked where the agent is, in its chat. `held`: nothing yet, for something else keeps the screen now. It
 * is the agent's computer that waits and asks again, as something there may keep it too. `stopped`: nothing, for the person
 * ended it at that computer. What they allowed before is over.
 */
export type ScreenAnswer =
  | {
      content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[];
      isError: boolean;
    }
  | { needs: { id: string; title: string; text: string; once: boolean | "always" } }
  | { held: string }
  | { stopped: true };
