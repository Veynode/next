/** Of the tree of an answer, before it is drawn or after. */
type Node = { type: string; value?: unknown; children?: readonly Node[] }

/** An amount, a date, a time, a version, an address: one word with a digit and at most a unit, such as `12.5ms`. */
const NUMBER = /^(?=.{1,40}$)[^\s\p{L}]*\d[^\s\p{L}]*(?:T[\d:.]+Z?|\p{L}{1,3}|[%°]C?)?$/u

/** Whether nothing but a number is in a cell of a table. It stays in one line, however wide it is. */
export const isNumber = (cell: Node): boolean => NUMBER.test(wordsIn(cell).trim())

const wordsIn = ({ value, children }: Node): string =>
  typeof value === "string" ? value : (children?.map(wordsIn).join("") ?? "")
