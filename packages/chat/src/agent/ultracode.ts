import type { SessionConfigOption } from "@veynode/protocol"
import { createContext } from "react"

/** The setting of Claude Code with which it works with many agents. Not every model and account has it. */
export const isUltracode = ({ id }: SessionConfigOption) => id === "ultracode"

/** The same for one prompt: the word in it, where it is not a part of a path or of another name. */
const WORD = /(?<![\w/.-])ultracode(?![\w/-]|\.\w)/gi

/** The words of a prompt that do something, with these settings. */
export const wordsThatShine = (config: SessionConfigOption[]) => (config.some(isUltracode) ? WORD : undefined)

export const ShiningContext = createContext<RegExp | undefined>(undefined)
