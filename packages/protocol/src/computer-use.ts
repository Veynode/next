/** What macOS asks the person to allow before a program can do this. */
export const COMPUTER_PERMISSIONS = ["accessibility", "screen_recording"] as const;
export type ComputerPermission = (typeof COMPUTER_PERMISSIONS)[number];

/**
 * An agent that sees and controls the apps of this computer. One session does at a time. `missing`: it wanted to and
 * could not, for the person has not given these permissions.
 */
export type ComputerUse = { sessionId: string; missing?: ComputerPermission[] };

export type ComputerUseStatus = {
  /** Whether Veynode has what it takes on this kind of computer. */
  available: boolean;
  /** Those the person has not given yet. */
  missing: ComputerPermission[];
  /** On a Mac the program they are given to, a path: Veynode's own for this, or the one that started Veynode, such as a terminal. */
  program?: string | undefined;
};
