/** Unpacked, one part of a file may have so much: a small file can be made to fill the memory. */
const MOST_UNPACKED = 64 * 1024 * 1024

const END = 0x06054b50
const ENTRY = 0x02014b50
/** The end of a zip without the comment that may follow. */
const END_SIZE = 22

/** Reads the texts in a zip by their names. Undefined: there is none of that name. */
export function openZip(bytes: Uint8Array<ArrayBuffer>): (name: string) => Promise<string | undefined> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - END_SIZE
  while (end >= 0 && view.getUint32(end, true) !== END) end--
  if (end < 0) throw new Error("This is not a zip")
  const entries = new Map<string, { method: number; size: number; at: number }>()
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0 && view.getUint32(at, true) === ENTRY; left--) {
    const nameSize = view.getUint16(at + 28, true)
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameSize))
    entries.set(name.toLowerCase(), {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    })
    at += 46 + nameSize + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return async (name) => {
    const entry = entries.get(name.toLowerCase())
    if (!entry) return undefined
    const from = entry.at + 30 + view.getUint16(entry.at + 26, true) + view.getUint16(entry.at + 28, true)
    const packed = bytes.subarray(from, from + entry.size)
    if (entry.method === 0) return new TextDecoder().decode(packed)
    if (entry.method !== 8) throw new Error("This zip is packed in a way that is not known")
    return unpacked(packed)
  }
}

async function unpacked(packed: Uint8Array<ArrayBuffer>): Promise<string> {
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader()
  const decoder = new TextDecoder()
  let text = ""
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.length
    if (size > MOST_UNPACKED) {
      void reader.cancel()
      throw new Error("This file is too large to show")
    }
    text += decoder.decode(value, { stream: true })
  }
}
