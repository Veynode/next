import { type RefObject, useEffect, useEffectEvent, useState } from "react"

/**
 * Takes the files that are dropped anywhere in the chat that `inside` is a part of: nobody has to aim at the composer.
 * True while files are held over it.
 */
export function useDroppedFiles(inside: RefObject<HTMLElement | null>, onFiles: (files: File[]) => void): boolean {
  const [held, setHeld] = useState(false)
  const take = useEffectEvent(onFiles)
  useEffect(() => {
    const chat = inside.current?.closest<HTMLElement>("[data-chat]") ?? inside.current
    if (!chat) return
    const listening = new AbortController()
    const on = (type: "dragenter" | "dragover" | "dragleave" | "drop", hear: (event: DragEvent) => void) =>
      chat.addEventListener(type, (event) => event.dataTransfer?.types.includes("Files") && hear(event), listening)
    // The next element is entered before the last one is left, and Safari does not say in `relatedTarget` which that
    // is. So the files are gone from the chat when they leave the element that they entered last.
    let entered: EventTarget | null = null
    on("dragenter", (event) => {
      event.preventDefault()
      entered = event.target
      setHeld(true)
    })
    on("dragover", (event) => {
      event.preventDefault()
      event.dataTransfer!.dropEffect = "copy"
    })
    on("dragleave", ({ target }) => target === entered && setHeld(false))
    on("drop", (event) => {
      event.preventDefault()
      setHeld(false)
      take([...event.dataTransfer!.files])
    })
    return () => listening.abort()
  }, [inside])
  return held
}
