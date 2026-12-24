const MOST_FOLDERS = 5
const MOST_FILES = 30

/**
 * What is offered of the files that were found: first the folders with these words in them, the topmost of each, with a
 * slash at the end. Then the files.
 */
export function withFolders(files: string[], words: string): string[] {
  // macOS may keep a letter and its accent apart.
  const plain = (text: string) => text.normalize("NFC").toLowerCase()
  const wanted = plain(words)
  const has = (path: string) => plain(path).includes(wanted)
  const folders = new Set<string>()
  for (const file of files)
    for (let end = file.indexOf("/"); end >= 0; end = file.indexOf("/", end + 1)) {
      const folder = file.slice(0, end + 1)
      if (!has(folder)) continue
      folders.add(folder)
      break
    }
  const shortest = [...folders].toSorted((a, b) => a.length - b.length)
  return [...shortest.slice(0, MOST_FOLDERS), ...files.slice(0, MOST_FILES)]
}
