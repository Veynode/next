/** A repository as the page shows it, sent anew after every change. */
export type GitStatus = {
  /** Where it is on this computer. The paths of its files begin there. */
  top: string;
  /** The last one. Null before the first. */
  commit: string | null;
  /** Null when no branch is checked out. */
  branch: string | null;
  /** The ones on this computer, the last changed first. */
  branches: string[];
  hasRemote: boolean;
  /** Commits that are only here, and those that are only on the remote as of the last time it was asked. */
  ahead: number;
  behind: number;
  /** Against the last commit. */
  uncommitted: GitChanges;
  /** Against where the branch left the main one, with what is not committed. Null on the main branch. */
  wholeBranch: GitChanges | null;
};

export type GitScope = "uncommitted" | "wholeBranch";

/** `files` ends at some length; the numbers count all of them. */
export type GitChanges = { files: GitFile[]; total: number; added: number; deleted: number };

export type GitFile = {
  /** From the repository's top, with `/`. */
  path: string;
  /** A renamed file is a deleted one and a new one. */
  kind: "new" | "changed" | "deleted" | "conflict";
  /** Null when it is not text, or too large to count. */
  lines: { added: number; deleted: number } | null;
  /** Why its text is not shown. */
  omitted?: GitOmitted;
  /** Another one means that its text changed. */
  version: string;
};

export type GitOmitted = "binary" | "large";

/** A file before and after. Null where there is none. */
export type GitText = { oldText: string | null; newText: string | null } | { omitted: GitOmitted };

/** Where a tool works. The host says so when it opens the App. */
export type Where = {
  folder: string;
  /** The folder is one of the host's own: a repository further up is not the person's to see here. */
  alone?: boolean | undefined;
};

/** What the tools answer. `state` names this status; null: the folder is in no repository. */
export type Changes = { state: string; status: GitStatus | null };
