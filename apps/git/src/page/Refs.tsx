import type { GitCommit } from "../git"

type Ref = { ref: string; name: string; kind: "head" | "local" | "remote" | "tag" }

const KINDS = [
  ["local", "refs/heads/"],
  ["remote", "refs/remotes/"],
  ["tag", "refs/tags/"],
] as const

/** What stands at a commit. A remote's branch where the one here is too says nothing new. */
function named({ refs }: Pick<GitCommit, "refs">, branch: string | null): Ref[] {
  const local = new Set(refs.map((ref) => ref.replace(/^refs\/heads\//, "")))
  return KINDS.flatMap(([kind, where]) =>
    refs
      .filter((ref) => ref.startsWith(where))
      .map((ref) => ({ ref, name: ref.slice(where.length), kind }))
      .filter(({ name }) => kind !== "remote" || !local.has(name.slice(name.indexOf("/") + 1)))
      .map((one) => (kind === "local" && one.name === branch ? { ...one, kind: "head" as const } : one)),
  ).toSorted((a, b) => Number(b.kind === "head") - Number(a.kind === "head"))
}

type RefsProps = {
  commit: Pick<GitCommit, "refs">
  /** The one that is checked out. */
  branch: string | null
  /** The others are only counted. */
  most?: number
}

export function Refs({ commit, branch, most = Infinity }: RefsProps) {
  const all = named(commit, branch)
  const rest = all.slice(most)
  return (
    <>
      {all.slice(0, most).map(({ ref, name, kind }) => (
        <span key={ref} data-slot="git-ref" data-kind={kind} title={name}>
          {name}
        </span>
      ))}
      {rest.length > 0 && (
        <span data-slot="git-ref" title={rest.map(({ name }) => name).join("\n")}>
          +{rest.length}
        </span>
      )}
    </>
  )
}
