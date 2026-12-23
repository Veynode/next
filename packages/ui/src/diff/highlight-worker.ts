import { colour } from "./highlight-engine"
import type { Answer, Question } from "./highlight-queue"

/** Colours code beside the page, which goes on meanwhile: see `highlightInWorker`. It gets one text at a time. */
addEventListener("message", ({ data: { extension, text, growing } }: MessageEvent<Question>) => {
  const answer = (colours: Answer) => postMessage(colours)
  // A language that did not load leaves the code plain.
  colour(extension, text, growing).then(answer, () => answer(undefined))
})
