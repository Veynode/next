import { Terminal } from "@veynode/ui"
import type { ReactNode } from "react"

type StepProps = { what: string; command: string }

/** From nothing to a node that runs. In development `vn` may be an installed one, which this page does not ask. */
const STEPS: StepProps[] = import.meta.env.DEV
  ? [{ what: "Run this in a terminal, and leave it open", command: "bun run dev:node" }]
  : [
      { what: "Install it once, in a terminal", command: "npm install -g @veynode/cli" },
      { what: "Or without npm", command: "curl -fsSL https://veynode.com/next/install.sh | sh" },
      { what: "Then start it, and leave the terminal open", command: "vn" },
    ]

/** How a computer gets Veynode. `children`: the steps after those. */
export const InstallSteps = ({ children }: { children?: ReactNode }) => (
  <ul className="flex w-full flex-col gap-4">
    {STEPS.map((step) => (
      <Step key={step.command} {...step} />
    ))}
    {children}
  </ul>
)

export const Step = ({ what, command }: StepProps) => (
  <li className="flex flex-col gap-1.5">
    <p className="px-3 text-sm text-muted-foreground">{what}</p>
    <Terminal command={command} output="" />
  </li>
)
