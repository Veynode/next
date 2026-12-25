import { dateAndTimeOf, whenOf } from "@veynode/ui"

import type { GitCommitDetail, GitStash, GitStatus } from "../git"
import { stashDeeds } from "./deeds"
import { Opened } from "./Opened"
import { Row, Rows } from "./Rows"
import { change, type Given, useView } from "./store"
import { useAsked } from "./use-asked"
import { useRun } from "./use-run"

const titleOf = ({ message }: GitStash) => message ?? "No message"

type StashesProps = { status: GitStatus; onAdd: ((files: Given[]) => void) | undefined }

/** What was put aside. One that is pressed opens over the others. */
export function Stashes({ status: { stashes }, onAdd }: StashesProps) {
  const { stash } = useView()
  const [, run] = useRun()
  const opened = stashes.find(({ hash }) => hash === stash)
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col" inert={opened !== undefined}>
        <Rows items={stashes} deedsOf={(each) => stashDeeds(each, run)}>
          {stashes.map((each) => (
            <Row
              key={each.hash}
              hash={each.hash}
              title={<span className="min-w-0 truncate max-md:text-base">{titleOf(each)}</span>}
              detail={[each.branch, whenOf(each.at)].filter(Boolean).join(" · ")}
              onClick={() => change({ stash: each.hash })}
            />
          ))}
        </Rows>
      </div>
      {opened && <StashPage key={opened.hash} stash={opened} onAdd={onAdd} />}
    </div>
  )
}

function StashPage({ stash, onAdd }: { stash: GitStash; onAdd: StashesProps["onAdd"] }) {
  const detail = useAsked<GitCommitDetail>("show", { commit: stash.hash, stash: true })
  const [busy, run] = useRun()
  return (
    <Opened
      name={<span className="font-medium">Stash</span>}
      title={titleOf(stash)}
      label={titleOf(stash)}
      back="Back to the stashes"
      side={`stash:${stash.hash}`}
      detail={detail}
      deeds={stashDeeds(stash, run)}
      busy={busy}
      onAdd={onAdd}
      onClose={() => change({ stash: undefined })}
    >
      <header className="flex flex-col gap-2 px-3 pt-1 pb-3 wrap-anywhere">
        <h1 className="text-base font-semibold">{titleOf(stash)}</h1>
        <p className="text-sm text-muted-foreground">
          {[stash.branch, dateAndTimeOf(stash.at)].filter(Boolean).join(" · ")}
        </p>
      </header>
    </Opened>
  )
}
