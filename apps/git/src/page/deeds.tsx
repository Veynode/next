import { toast } from "@veynode/ui"
import {
  CherryIcon,
  CopyIcon,
  GitBranchPlusIcon,
  GitCompareIcon,
  GitMergeIcon,
  ArrowRightLeftIcon,
  PackageOpenIcon,
  PencilIcon,
  TagIcon,
  Trash2Icon,
  Undo2Icon,
  UploadIcon,
} from "lucide-react"

import type { GitCommit, GitStash, GitStatus } from "../git"
import type { Deed } from "./MoreMenu"
import type { Naming } from "./NameDialog"
import { act, amendLast, change, read } from "./store"

type Means = {
  status: Pick<GitStatus, "branch" | "commit" | "hasRemote">
  run: (request: Promise<void>) => void
  /** Asks for a name. */
  onName: (naming: Naming) => void
}

/** How a commit's name is written. */
export const shortOf = (hash: string): string => hash.slice(0, 8)

/** A branch's name without what kind it is. */
export const nameOf = (ref: string): string => ref.replace(/^refs\/(heads|remotes)\//, "")

/** `from`: a commit or a branch, for Git and for the person. What is not committed comes along. */
export const newBranch = (from?: { ref: string; name: string }): Naming => ({
  title: "New branch",
  at: from && `From ${from.name}`,
  verb: "Create",
  onName: (branch) => act("switch", { branch, create: true, from: from?.ref }),
})

export const renameBranch = (branch: string): Naming => ({
  title: "Rename branch",
  name: branch,
  verb: "Rename",
  onName: async (to) => {
    await act("rename_branch", { branch, to })
    const { log } = read()
    if (log.ref === `refs/heads/${branch}`) change({ log: { ...log, ref: `refs/heads/${to}` } })
  },
})

const newTag = (commit: string): Naming => ({
  title: "New tag",
  at: `On ${shortOf(commit)}`,
  verb: "Create",
  onName: (tag) => act("tag", { tag, commit }),
})

/** Goes to a branch, given in full. */
export const switchTo = (ref: string): Promise<void> =>
  ref.startsWith("refs/heads/")
    ? act("switch", { branch: nameOf(ref), create: false })
    : act("switch_remote", { branch: nameOf(ref) })

/** What can be done with a commit, and with the tags it has. */
export function commitDeeds(
  { hash, parents, refs }: Pick<GitCommit, "hash" | "parents" | "refs">,
  { status: { branch, commit, hasRemote }, run, onName }: Means,
): Deed[] {
  const tags = refs.filter((ref) => ref.startsWith("refs/tags/")).map((ref) => ref.slice("refs/tags/".length))
  // A page that did not come over HTTPS has no clipboard.
  const copy = () => void (async () => navigator.clipboard.writeText(hash))().catch(() => toast.error("Could not copy"))
  const amend = () => {
    change({ scope: "uncommitted", opened: undefined })
    amendLast(true)
  }
  return [
    ...(hash === commit ? [{ name: "Amend", icon: <PencilIcon />, onClick: amend }] : []),
    { name: "Copy hash", icon: <CopyIcon />, onClick: copy },
    {
      name: "New branch from here",
      icon: <GitBranchPlusIcon />,
      onClick: () => onName(newBranch({ ref: hash, name: shortOf(hash) })),
    },
    { name: "New tag here", icon: <TagIcon />, onClick: () => onName(newTag(hash)) },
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
    ...tags.flatMap((tag) => [
      ...(hasRemote
        ? [
            {
              name: `Push tag ${tag}`,
              icon: <UploadIcon />,
              // Nothing on the page is another one after that.
              onClick: () => run(act("push_tag", { tag }).then(() => toast.done(`Pushed ${tag}`))),
            },
          ]
        : []),
      {
        name: `Delete tag ${tag}`,
        icon: <Trash2Icon />,
        sure: "Delete this tag",
        onClick: () => run(act("delete_tag", { tag })),
      },
    ]),
  ]
}

/** What can be done with a branch, given in full, that is not checked out. `isOpen`: it is compared already. */
export function branchDeeds(ref: string, { status: { branch }, run, onName }: Means, isOpen = false): Deed[] {
  const name = nameOf(ref)
  return [
    { name: "Switch to it", icon: <ArrowRightLeftIcon />, onClick: () => run(switchTo(ref)) },
    { name: "New branch from it", icon: <GitBranchPlusIcon />, onClick: () => onName(newBranch({ ref, name })) },
    ...(branch
      ? [
          ...(isOpen
            ? []
            : [{ name: `Compare with ${branch}`, icon: <GitCompareIcon />, onClick: () => change({ opened: ref }) }]),
          { name: `Merge into ${branch}`, icon: <GitMergeIcon />, onClick: () => run(act("merge", { ref })) },
        ]
      : []),
    ...(ref.startsWith("refs/heads/")
      ? [
          { name: "Rename", icon: <PencilIcon />, onClick: () => onName(renameBranch(name)) },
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
