import { createContext } from "react"

/** What an agent may be said to do while it thinks. None of them says what it does, or that it goes badly. */
const WORDS = [
  "Pondering",
  "Tinkering",
  "Noodling",
  "Puzzling",
  "Brewing",
  "Untangling",
  "Rummaging",
  "Simmering",
  "Whittling",
  "Musing",
  "Percolating",
  "Sketching",
  "Kneading",
  "Wandering",
  "Conjuring",
  "Doodling",
  "Marinating",
  "Foraging",
  "Unspooling",
  "Daydreaming",
  "Juggling",
  "Humming",
  "Sculpting",
  "Mulling",
]

/** One word for a whole turn, by the id of its prompt: the same one each time that is drawn, and on every computer. */
export function thinkingWord(promptId: string) {
  const sum = [...promptId].reduce((all, letter) => (all * 31 + letter.charCodeAt(0)) % 9973, 0)
  return `${WORDS[sum % WORDS.length]}…`
}

/** The word of the turn that goes on. */
export const ThinkingContext = createContext("Thinking…")
