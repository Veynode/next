import { toast } from "@veynode/ui"
import {
  CherryIcon,
  CopyIcon,
  GitBranchPlusIcon,
  GitMergeIcon,
  ArrowRightLeftIcon,
  PackageOpenIcon,
  PencilIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react"

import type { GitCommit, GitStash } from "../git"
import type { From } from "./BranchDialog"
import type { Deed } from "./MoreMenu"
import { act, amendLast, change } from "./store"

type Means = {
  /** The one that is checked out. */
  branch: string | null
  run: (request: Promise<void>) => void
  /** Asks for the name of a new one. */
  onBranch: (from: From) => void
}

/** How a commit's name is written. */
export const shortOf = (hash: string): string => hash.slice(0, 8)

/** A branch's name without what kind it is. */
export const nameOf = (ref: string): string => ref.replace(/^refs\/(heads|remotes)\//, "")

/** Goes to a branch, given in full. */
export const switchTo = (ref: string): Promise<void> =>
  ref.startsWith("refs/heads/")
    ? act("switch", { branch: nameOf(ref), create: false })
    : act("switch_remote", { branch: nameOf(ref) })

/** What can be done with a commit. `isLast`: it is the one the folder is at. */
export function commitDeeds(
  { hash, parents }: Pick<GitCommit, "hash" | "parents">,
  { branch, run, onBranch, isLast }: Means & { isLast: boolean },
): Deed[] {
  // A page that did not come over HTTPS has no clipboard.
  const copy = () => void (async () => navigator.clipboard.writeText(hash))().catch(() => toast.error("Could not copy"))
  const amend = () => {
    change({ scope: "uncommitted", opened: undefined })
    amendLast(true)
  }
  return [
    ...(isLast ? [{ name: "Amend", icon: <PencilIcon />, onClick: amend }] : []),
    { name: "Copy hash", icon: <CopyIcon />, onClick: copy },
    {
      name: "New branch from here",
      icon: <GitBranchPlusIcon />,
      onClick: () => onBranch({ ref: hash, name: shortOf(hash) }),
    },
    // Of a merge Git would have to be told which side counts.
    ...(parents.length > 1
      ? []
      : [
          {
            name: branch ? `Cherry-pick to ${branch}` : "Cherry-pick",
            icon: <CherryIcon />,
            onClick: () => run(act("cherry_pick", { commit: hash })),
          },
          { name: "Revert", icon: <Undo2Icon />, onClick: () => run(act("revert", { commit: hash })) },
        ]),
  ]
}

/** What can be done with a branch, given in full, that is not checked out. */
export function branchDeeds(ref: string, { branch, run, onBranch }: Means): Deed[] {
  const name = nameOf(ref)
  return [
    { name: "Switch to it", icon: <ArrowRightLeftIcon />, onClick: () => run(switchTo(ref)) },
    { name: "New branch from it", icon: <GitBranchPlusIcon />, onClick: () => onBranch({ ref, name }) },
    ...(branch
      ? [{ name: `Merge into ${branch}`, icon: <GitMergeIcon />, onClick: () => run(act("merge", { ref })) }]
      : []),
    ...(ref.startsWith("refs/heads/")
      ? [
          {
            name: "Delete",
            icon: <Trash2Icon />,
            sure: "Delete this branch",
            onClick: () => run(act("delete_branch", { branch: name })),
          },
        ]
      : []),
  ]
}

/** What can be done with a stash. What came back is shown. */
export function stashDeeds({ hash }: GitStash, run: Means["run"]): Deed[] {
  const bringBack = (drop: boolean) => () =>
    run(act("unstash", { stash: hash, drop }).then(() => change({ scope: "uncommitted", stash: undefined })))
  return [
    { name: "Pop", icon: <PackageOpenIcon />, onClick: bringBack(true) },
    { name: "Apply", icon: <CopyIcon />, onClick: bringBack(false) },
    {
      name: "Drop",
      icon: <Trash2Icon />,
      sure: "Drop this stash",
      onClick: () => run(act("drop_stash", { stash: hash })),
    },
  ]
}
