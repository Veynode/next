import { Skeleton } from "@veynode/ui"

/** What was asked, and the lines of its answer, in % of the column. */
const TALK = [
  { asked: 42, lines: [94, 88, 61] },
  { asked: 28, lines: [90, 96, 83, 45] },
]

/** Where a talk will stand until it is drawn: as wide as it, and from the same line on. */
export function TalkSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="min-h-0 flex-1 overflow-hidden">
      <div className="mx-auto flex w-full max-w-[50rem] flex-col gap-6 px-4 pt-[calc(var(--title-inset,0px)+24px)]">
        {TALK.map(({ asked, lines }) => (
          <div key={asked} className="flex flex-col gap-3">
            <Skeleton className="mb-3 h-10 self-end" style={{ width: `${asked}%` }} />
            {lines.map((width) => (
              <Skeleton key={width} className="h-3.5 rounded-full" style={{ width: `${width}%` }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
