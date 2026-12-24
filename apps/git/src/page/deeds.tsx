import { toast } from "@veynode/ui"
import {
  CherryIcon,
  CopyIcon,
  FoldVerticalIcon,
  GitBranchPlusIcon,
  GitCompareIcon,
  GitMergeIcon,
  GitPullRequestArrowIcon,
  ArrowRightLeftIcon,
  PackageOpenIcon,
  PencilIcon,
  RotateCcwIcon,
  TagIcon,
  Trash2Icon,
  Undo2Icon,
  UploadIcon,
} from "lucide-react"

import {
  CONFLICTS,
  FOLLOWS,
  LEAVES,
  type GitCommit,
  type GitCommitDetail,
  type GitStash,
  type GitStatus,
  type Moved,
} from "../git"
import type { Deed } from "./MoreMenu"
import type { Naming } from "./NameDialog"
import type { Goal } from "./ResetDialog"
import { act, amendLast, ask, change, read } from "./store"

export type Means = {
  status: Pick<GitStatus, "branch" | "commit" | "hasRemote">
  run: (request: Promise<unknown>) => void
  /** Asks for a name. */
  onName: (naming: Naming) => void
  /** Asks what becomes of the files. */
  onReset: (goal: Goal) => void
  /** It is known that the branch here has this commit. */
  isOwn: (hash: string) => boolean
}

/** How a commit's name is written. */
export const shortOf = (hash: string): string => hash.slice(0, 8)

/** A branch's name without what kind it is. */
export const nameOf = (ref: string): string => ref.replace(/^refs\/(heads|remotes)\//, "")

/**
 * Moves the branch `on` to other commits, and offers to take that back. An agent may have gone to another one meanwhile.
 * `keeps`: the files stay as they are.
 */
async function move(
  said: string,
  tool: string,
  args: { on: string | null; [name: string]: unknown },
  keeps = false,
): Promise<Moved | undefined> {
  const moved = await act(tool, args)
  if (!moved || moved.from === moved.to) return
  const back = { from: moved.to, to: moved.from, keeps, on: args.on }
  const undo = () => void act("reset", back).catch((error: Error) => toast.error(error.message))
  toast.undo(said, undo, () => {})
  return moved
}

/** What comes from elsewhere may not fit here. Then nothing has changed, and the person can have it with its conflicts. */
async function bring(tool: string, args: Record<string, unknown>, doing = act(tool, args)): Promise<void> {
  try {
    await doing
  } catch (error) {
    const { message } = error as Error
    if (!message.startsWith(CONFLICTS)) throw error
    const resolve = async () => {
      await act(tool, { ...args, stays: true })
      change({ scope: "uncommitted", opened: undefined })
    }
    const onClick = () => void resolve().catch((failed: Error) => toast.error(failed.message))
    const [title = "", detail] = message.split(". ")
    toast.offer(title, "Resolve", onClick, { detail })
  }
}

/** The branch here gets the commits of another one, given in full. */
export const mergeHere = (ref: string, { branch }: Pick<GitStatus, "branch">): Promise<void> =>
  bring("merge", { ref, on: branch })
export const rebaseOnto = (ref: string, { branch }: Pick<GitStatus, "branch">): Promise<void> =>
  bring("rebase", { ref, on: branch }, move(`Rebased ${branch} onto ${nameOf(ref)}`, "rebase", { ref, on: branch }))

/** Goes to another branch. Commits that are on none stay behind, so the person is asked first. */
async function go(tool: string, args: Record<string, unknown>): Promise<void> {
  try {
    await act(tool, args)
  } catch (error) {
    const { message } = error as Error
    if (!message.startsWith(LEAVES)) throw error
    const leave = () => void act(tool, { ...args, sure: true }).catch((failed: Error) => toast.error(failed.message))
    toast.offer(message, "Switch anyway", leave, { detail: "A new branch keeps them" })
  }
}

/** `from`: a commit or a branch, for Git and for the person. What is not committed comes along. */
export const newBranch = (from?: { ref: string; name: string }): Naming => ({
  title: "New branch",
  at: from && `From ${from.name}`,
  verb: "Create",
  onName: (branch) => go("switch", { branch, create: true, from: from?.ref }),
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

/** The commit gets another message. `before`: it becomes one with the commit that is called so. */
async function newMessage(on: string | null, hash: string, before?: string): Promise<Naming> {
  const all = [...(before === undefined ? [] : [before]), hash]
  const commits = await Promise.all(all.map((commit) => ask<GitCommitDetail>("show", { commit })))
  const how = before === undefined ? "reword" : "squash"
  return {
    title: before === undefined ? "Edit message" : "Squash into one commit",
    at: before === undefined ? `Of ${shortOf(hash)}` : `${shortOf(before)} and ${shortOf(hash)}`,
    name: commits.map(({ message }) => message).join("\n\n"),
    text: true,
    // Two messages may do as they are.
    ...(before !== undefined && { asIs: true }),
    verb: before === undefined ? "Save" : "Squash",
    onName: async (message) => {
      const said = before === undefined ? "Changed the message" : "Squashed two commits"
      await move(said, "edit_commit", { commit: hash, how, message, on })
      change({ opened: undefined })
    },
  }
}

/** Goes to a branch, given in full. */
export const switchTo = (ref: string): Promise<void> =>
  ref.startsWith("refs/heads/")
    ? go("switch", { branch: nameOf(ref), create: false })
    : go("switch_remote", { branch: nameOf(ref) })

/** One made from `origin/main` may follow that. It is never pushed there, but can get one of its own name. */
export async function push(on: string | null): Promise<void> {
  try {
    await act("push", { on })
  } catch (error) {
    const { message } = error as Error
    if (!message.startsWith(FOLLOWS)) throw error
    const pushOwn = () => void act("push", { on, asOwn: true }).catch((failed: Error) => toast.error(failed.message))
    toast.offer(message, "Push as its own", pushOwn, { detail: `${on} gets a branch of its name there` })
  }
}

/** What can be done with a commit, and with the tags it has. */
export function commitDeeds(
  { hash, parents, refs }: Pick<GitCommit, "hash" | "parents" | "refs">,
  { status: { branch, commit, hasRemote }, run, onName, onReset, isOwn }: Means,
): Deed[] {
  const [parent] = parents
  const isMerge = parents.length > 1
  const own = branch !== null && isOwn(hash)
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
    // The branch here has its own already. Of a merge Git would have to be told which side counts.
    ...(isMerge || own
      ? []
      : [
          {
            name: branch ? `Cherry-pick to ${branch}` : "Cherry-pick",
            icon: <CherryIcon />,
            onClick: () => run(bring("cherry_pick", { commit: hash, on: branch })),
          },
        ]),
    ...(isMerge
      ? []
      : [{ name: "Revert", icon: <Undo2Icon />, onClick: () => run(bring("revert", { commit: hash, on: branch })) }]),
    ...(own && !isMerge && hash !== commit
      ? [{ name: "Edit message", icon: <PencilIcon />, onClick: () => run(newMessage(branch, hash).then(onName)) }]
      : []),
    ...(own && !isMerge && parent !== undefined
      ? [
          {
            name: "Squash into the one before",
            icon: <FoldVerticalIcon />,
            onClick: () => run(newMessage(branch, hash, parent).then(onName)),
          },
        ]
      : []),
    ...(branch !== null && hash !== commit
      ? [
          {
            name: `Reset ${branch} to here`,
            icon: <RotateCcwIcon />,
            onClick: () => onReset(resetTo(branch, hash, shortOf(hash), { commit, run })),
          },
        ]
      : []),
    ...(own && !isMerge
      ? [
          {
            name: "Drop",
            icon: <Trash2Icon />,
            sure: "Drop this commit",
            onClick: () =>
              run(
                move("Dropped a commit", "edit_commit", { commit: hash, how: "drop", message: "", on: branch }).then(
                  () => change({ opened: undefined }),
                ),
              ),
          },
        ]
      : []),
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

const resetTo = (
  branch: string,
  to: string,
  name: string,
  { commit, run }: { commit: string | null; run: Means["run"] },
): Goal => ({
  to,
  name,
  onReset: (keeps) => run(move(`Reset ${branch} to ${name}`, "reset", { from: commit, to, keeps, on: branch }, keeps)),
})

/** What can be done with a branch, given in full, that is not checked out. `isOpen`: it is compared already. */
export function branchDeeds(
  ref: string,
  { status: { branch, commit }, run, onName, onReset }: Means,
  isOpen = false,
): Deed[] {
  const name = nameOf(ref)
  return [
    { name: "Switch to it", icon: <ArrowRightLeftIcon />, onClick: () => run(switchTo(ref)) },
    { name: "New branch from it", icon: <GitBranchPlusIcon />, onClick: () => onName(newBranch({ ref, name })) },
    ...(branch
      ? [
          ...(isOpen
            ? []
            : [{ name: `Compare with ${branch}`, icon: <GitCompareIcon />, onClick: () => change({ opened: ref }) }]),
          { name: `Merge into ${branch}`, icon: <GitMergeIcon />, onClick: () => run(mergeHere(ref, { branch })) },
          {
            name: `Rebase ${branch} onto it`,
            icon: <GitPullRequestArrowIcon />,
            onClick: () => run(rebaseOnto(ref, { branch })),
          },
          {
            name: `Reset ${branch} to it`,
            icon: <RotateCcwIcon />,
            onClick: () => onReset(resetTo(branch, ref, name, { commit, run })),
          },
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
