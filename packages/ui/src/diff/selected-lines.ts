/** The lines of a diff (`DiffView`) that are selected, also in part, by their places in `FileDiffModel.lines`. */
export function selectedLines(diff: Element, selection: Range): number[] {
  return [...diff.querySelectorAll<HTMLElement>('[data-slot="stretch"]')].flatMap((stretch) => {
    const from = Number(stretch.dataset.from)
    if (stretch.dataset.far === undefined)
      return [...stretch.children].flatMap((row, i) => {
        const line = allOf(row.querySelector('[data-slot="diff-text"]')!)
        // What is said to a screen reader is no part of it.
        line.setStartAfter(line.startContainer.firstChild!)
        return selectedOf(line, selection) ? [from + i] : []
      })
    // Away from the view its lines are one text.
    const before = allOf(stretch)
    const part = selectedOf(allOf(stretch), selection)
    if (!part) return []
    before.setEnd(part.startContainer, part.startOffset)
    const first = from + before.toString().split("\n").length - 1
    return part
      .toString()
      .replace(/\n$/, "")
      .split("\n")
      .map((_, i) => first + i)
  })
}

function allOf(node: Node): Range {
  const range = document.createRange()
  range.selectNodeContents(node)
  return range
}

/** What of `all` is selected. */
function selectedOf(all: Range, selection: Range): Range | undefined {
  const part = all.cloneRange()
  if (selection.compareBoundaryPoints(Range.START_TO_START, part) > 0)
    part.setStart(selection.startContainer, selection.startOffset)
  if (selection.compareBoundaryPoints(Range.END_TO_END, part) < 0)
    part.setEnd(selection.endContainer, selection.endOffset)
  // Of what ends before this, or begins after it, both ends are now in one place.
  return part.toString() ? part : undefined
}
