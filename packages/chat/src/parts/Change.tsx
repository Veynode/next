import { FileDiff, type FileDiffProps } from "@veynode/ui"

import { useKept } from "./kept"

const FOLDED: ReadonlySet<number> = new Set()

type ChangeProps = Pick<FileDiffProps, "path" | "oldText" | "newText"> & {
  /** What tells it from the others in its row. */
  name: string
  /** Whether it is open at first. */
  open: boolean
}

/** A changed file in a chat, which stays as the person left it. */
export function Change({ name, open: first, ...diff }: ChangeProps) {
  const [open, setOpen] = useKept(name, first)
  const [unfolded, setUnfolded] = useKept(`${name} unfolded`, FOLDED)
  return <FileDiff {...diff} open={open} onOpenChange={setOpen} unfolded={unfolded} onUnfoldedChange={setUnfolded} />
}
