/** A repository as the page shows it, sent anew after every change. */
export type GitStatus = {
  /** Where it is on this computer. The paths of its files begin there. */
  top: string;
  /**
   * Where the folder it was asked for is in it: with a slash at the end, or empty for its top. The web app marks the
   * files of a chat's folder with it.
   */
  folder: string;
  /** The last one. Null before the first. */
  commit: string | null;
  /** All that it says. Empty before the first. */
  message: string;
  /** Null when no branch is checked out. */
  branch: string | null;
  /** The ones on this computer, the last changed first. The list ends at some length. */
  branches: string[];
  /** Those of the remotes as of the last time they were asked, such as `origin/main`. As above. */
  remoteBranches: string[];
  /** How many are in neither list. */
  otherBranches: number;
  /** Another one means that some branch or tag is new, gone or elsewhere, and with it the history. */
  refs: string;
  hasRemote: boolean;
  /** The branch it is pushed to and pulled from, such as `origin/main`. Null while it follows none. */
  upstream: string | null;
  /** Commits that are only here, and those that are only on the remote as of the last time it was asked. */
  ahead: number;
  behind: number;
  /**
   * With commits on both sides: the remote's last one was on this branch once, so those here were made again, as by an
   * amend. False: somebody else has pushed. Undefined where Git does not remember.
   */
  wasHere?: boolean | undefined;
  /** What was put aside, the last first. The list ends at some length. */
  stashes: GitStash[];
  /** It is the branch that others start from. */
  isMain: boolean;
  /** What was begun here and waits for the person, mostly for its conflicts. */
  underWay: GitUnderWay | null;
  /** How many files are in conflict. */
  conflicts: number;
  /** Against the last commit. */
  uncommitted: GitChanges;
  /** Against where the branch left the main one, with what is not committed. Null on the main branch. */
  wholeBranch: GitChanges | null;
};

/** `ours` and `theirs`: what its two sides are called. Of a rebase `ours` is what it goes onto. */
export type GitUnderWay = { what: "merge" | "rebase" | "cherry-pick" | "revert"; ours: string; theirs: string };

/** How a refusal begins that there would be conflicts. The same can then be asked for with them. */
export const CONFLICTS = "Conflicts in ";

/** How a refusal begins to take back what waits, because of other files. Who is `sure` can still do it. */
export const TAKES_ALONG = "This would also take back ";

/** How a refusal begins to go to another branch, because of commits that are on none. As above. */
export const LEAVES = "This would leave ";

/** How a refusal to push begins, because the branch would go to one of another name. It can get one of its own there. */
export const FOLLOWS = "This branch follows another one, ";

/** How a refusal to pull ends when there are commits on both sides. The person then says how they come together. */
export const BOTH_NEW = "both have new commits";

/**
 * A file that Git could not merge. `names`: what its marks call the two sides. Its two versions, which are the same but
 * for the conflicts; or, where there is no text to choose from, which of the two there are.
 */
/**
 * How a file's conflict ends: with all of one side's file, which may be that there is none; with one side at each place
 * where they differ; or with ours, where these lines of theirs have taken the place of ours.
 */
export type GitTake = "ours" | "theirs" | "ourPlaces" | "theirPlaces" | GitBlock[];

export type GitConflict = { version: string; names: [ours: string, theirs: string] | null } & (
  | { ours: string; theirs: string }
  | { there: { ours: boolean; theirs: boolean } }
);

export type GitScope = "uncommitted" | "wholeBranch";

/**
 * What a file is compared in: one of the above, a commit with the one before it, a stash with what it was made on, or two
 * commits, `compare:<hash>..<hash>`.
 */
export type GitSide = GitScope | `${"commit" | "stash" | "compare"}:${string}`;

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

/** Lines of a file that others take the place of, each from the first of them to before the last. The file starts at 0. */
export type GitBlock = { old: [from: number, to: number]; new: [from: number, to: number] };

/** Some of the changes in a file, in their order. `version`: that of the file they were read in. */
export type GitPart = { path: string; version: string; blocks: GitBlock[] };

/** What a commit is made of. */
export type GitCommitOf = {
  message: string;
  /** The files that go into it as they are now. Null: everything. */
  paths: string[] | null;
  /** The files that go into it only in part. */
  parts?: GitPart[] | undefined;
  /** The last commit, if this takes its place. */
  amend?: string | undefined;
  /** The branch it is meant for, null for none. */
  on?: string | null | undefined;
};

/** Changes that were put aside. Git keeps them as a commit. */
export type GitStash = {
  hash: string;
  /** What the person called it. Null when they did not. */
  message: string | null;
  /** Where it was made. Null when no branch was checked out. */
  branch: string | null;
  /** In milliseconds. */
  at: number;
};

export type GitCommit = {
  /** Its whole name. */
  hash: string;
  /** Two or more: it is a merge. */
  parents: string[];
  author: string;
  /** When it was made here, in milliseconds. */
  at: number;
  /** What stands at it, in full: `refs/heads/main`. */
  refs: string[];
  /** The first line of its message. */
  subject: string;
  /** The branch here has it too. Only said of some commits of all branches: a whole list says it by their parents. */
  isOwn?: true;
};

/** What a history is of, and what is looked for in it. */
export type GitLogOf = {
  /** `HEAD` or a branch in full, such as `refs/remotes/origin/main`. Null: all branches. */
  ref: string | null;
  /** Not the commits that this has too, named as above or a commit. */
  without?: string | undefined;
  /** Only the commits that changed this file, under the names it had. */
  path?: string | undefined;
  /** A part of the message or the author, or how a commit's name begins. */
  query?: string | undefined;
};

/** The newest first. `more`: there are older ones. */
export type GitLog = { commits: GitCommit[]; more: boolean };

/** One commit. `message`: all of it, `body`: after the first line. `changes`: against the first of its parents. */
export type GitCommitDetail = GitCommit & { email: string; message: string; body: string; changes: GitChanges };

/** A branch against the one that is checked out: `ahead` commits that only it has, `behind` that only this one has. */
export type GitComparison = {
  ahead: number;
  behind: number;
  /** The commit where both were the same, or Git's name for nothing, and the branch's last one. */
  base: string;
  tip: string;
  /** From `base` to `tip`. */
  changes: GitChanges;
};

/** A file, and which commit each of its lines is from. */
export type GitBlame =
  | {
      lines: string[];
      commits: Pick<GitCommit, "hash" | "author" | "at" | "subject">[];
      /** Lines that follow each other: their commit's place in the list, or null when they are not committed. */
      runs: { commit: number | null; count: number }[];
    }
  | { omitted: GitOmitted };

/** Where a tool works. The host says so when it opens the App. */
export type Where = {
  folder: string;
  /** The folder is one of the host's own: a repository further up is not the person's to see here. */
  alone?: boolean | undefined;
};

/** A tool has the branch end at another commit than before. */
export type Moved = { from: string; to: string };

/** Said where there is no status. */
export const NO_REPOSITORY = "This folder is not in a Git repository";
export const NO_GIT = "Git is not installed on this computer";

/**
 * What the tools answer. `state` names this status; null: the folder is in no repository, or this computer has no Git.
 */
export type Changes = { state: string; status: GitStatus | null; hasGit?: false; moved?: Moved };
