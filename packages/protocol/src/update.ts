/** What a computer knows of its own version, and of a newer one. */
export type Update = {
  /** The one that runs. */
  version: string;
  /** The newer one. Undefined: there is none, as far as it knows. */
  next?: string | undefined;
  /**
   * How far it is with that one. `found`: it is not here yet. `coming`: it is on its way. `ready`: it is here, and takes
   * the place of this one when nobody uses it. `starting`: it does so now.
   */
  stage: "found" | "coming" | "ready" | "starting";
  /** While it is `coming`: how much of it is here, from 0 to 1. */
  share?: number | undefined;
  /** It cannot do it itself. */
  byHand?: ByHand | undefined;
  /** What went wrong with that version. `isBack`: it did not start, and the one before runs again. */
  failed?: { why: string; isBack: boolean } | undefined;
};

/**
 * `permission`: its files are not this account's to change. `terminal`: it runs in a terminal of the person's, who has to
 * start it there again. `unknown`: nobody knows how it was installed. `command`: what brings the newer one.
 * `inPowerShell`: it is for that one of Windows, which knows no `&&`.
 */
export type ByHand = { why: "permission" | "terminal" | "unknown"; command: string; inPowerShell?: true | undefined };

/** The chats that an update would break into, by their titles. */
export type Interrupted = { sessionId: string; title: string }[];
