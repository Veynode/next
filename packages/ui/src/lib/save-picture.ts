/** Whether a file goes to the system's own sheet, where a phone also saves pictures. A computer saves it as a download. */
export function sharesFiles(): boolean {
  if (typeof navigator.canShare !== "function" || !matchMedia("(pointer: coarse)").matches) return false
  return navigator.canShare({ files: [new File([], "picture.png", { type: "image/png" })] })
}

export async function savePicture({ src, name }: { src: string; name: string }): Promise<void> {
  const blob = await (await fetch(src)).blob()
  if (sharesFiles()) {
    try {
      return await navigator.share({ files: [new File([blob], name, { type: blob.type })] })
    } catch (error) {
      // The person closed the sheet.
      if (error instanceof DOMException && error.name === "AbortError") return
      throw error
    }
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
