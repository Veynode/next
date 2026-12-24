import { ROW_MARK } from "@veynode/ui"
import { PlusIcon } from "lucide-react"
import type { ReactNode } from "react"

type LineProps = { icon: ReactNode; name: string; detail: string; onOpen: () => void; children?: ReactNode }

/** One thing on a shelf. A press anywhere on what holds it opens it. `children`: what stands at its end, over that. */
export const Line = ({ icon, name, detail, onOpen, children }: LineProps) => (
  <div className="flex h-15 items-center gap-3 max-md:h-16">
    {icon}
    <div className="min-w-0 flex-1 text-sm max-md:text-base">
      {/* As large as all of it. */}
      <button
        type="button"
        className="block max-w-full truncate font-medium after:absolute after:inset-0"
        onClick={onOpen}
      >
        {name}
      </button>
      <span className="block truncate text-muted-foreground max-md:text-sm">{detail}</span>
    </div>
    {children}
  </div>
)

export const OwnLine = (about: Pick<LineProps, "detail" | "onOpen">) => (
  <Line
    icon={
      <span className="grid shrink-0 place-items-center" style={{ width: ROW_MARK, height: ROW_MARK }}>
        <PlusIcon className="size-5" />
      </span>
    }
    name="Add your own"
    {...about}
  />
)

/** What there is to know about one, each a `div` with its `dt` and `dd`. */
export const Facts = ({ children }: { children: ReactNode }) => (
  <dl className="divide-y text-sm max-md:text-base [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:py-2.5 [&_dd]:min-w-0 [&_dd]:truncate [&_dt]:text-muted-foreground">
    {children}
  </dl>
)
