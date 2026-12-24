import { GATEWAY } from "@veynode/protocol"
import { Terminal } from "@veynode/ui"

/** The same for every gateway: it is the program that is installed, and that is in one place. */
export const INSTALL = `curl -fsSL ${GATEWAY}/install.sh |`
/** In PowerShell, which every Windows has. */
export const INSTALL_WINDOWS = `irm ${GATEWAY}/install.ps1 | iex`

type StepProps = { what: string; command: string }

/** From nothing to a node that runs. In development `vn` may be an installed one, which this page does not ask. */
const STEPS: StepProps[] = import.meta.env.DEV
  ? [{ what: "Run this in a terminal, and leave it open", command: "bun run dev:node" }]
  : [
      { what: "Install it once, in a terminal", command: "npm install -g @veynode/cli" },
      { what: "Or without npm", command: `${INSTALL} sh` },
      { what: "On Windows, in PowerShell", command: INSTALL_WINDOWS },
      { what: "Then start it", command: "vn" },
    ]

/** How this computer gets Veynode. */
export const InstallSteps = () => (
  <ul className="flex w-full flex-col gap-4">
    {STEPS.map(({ what, command }) => (
      <li key={command} className="flex flex-col gap-1.5">
        <p className="px-3 text-sm text-muted-foreground">{what}</p>
        <Terminal command={command} output="" />
      </li>
    ))}
  </ul>
)
