import { readPrompt } from "./prompt-text"

/** The prompts of a log as they were typed, without what went along. What was asked twice in a row is there once. */
export function recalled(prompts: string[]): string[] {
  const typed = prompts.flatMap((all) => {
    const { text, files } = readPrompt(all)
    const command = files[0]?.ran?.command
    // As the field has them, or they are not the same any more.
    const words = (text || (command ? `!${command}` : "")).replace(/\r\n?/g, "\n").trim()
    return words ? [words] : []
  })
  return typed.filter((words, i) => words !== typed[i - 1])
}
