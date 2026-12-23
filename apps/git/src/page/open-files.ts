import type { GitChanges } from "../git"

/** With more than this the files start closed: then the list is what one looks for first. */
const OPEN_FILES = 8
const OPEN_LINES = 400

export const areSmall = ({ total, added, deleted }: Pick<GitChanges, "total" | "added" | "deleted">): boolean =>
  total <= OPEN_FILES && added + deleted <= OPEN_LINES
