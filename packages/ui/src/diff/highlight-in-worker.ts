import { highlightWith } from "./highlight-queue"

/**
 * Colours code in a worker from now on. The first text in a language takes Safari some 0.3 s, in which the page would
 * stand still. An app whose page may not have one leaves this out, and the page does it.
 */
export const highlightInWorker = () =>
  highlightWith(() => new Worker(new URL("./highlight-worker.ts", import.meta.url), { type: "module" }))
