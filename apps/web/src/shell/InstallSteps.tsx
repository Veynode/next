import { GATEWAY } from "@veynode/protocol"
import { Terminal } from "@veynode/ui"

/** The same for every gateway: it is the program that is installed, and that is in one place. */
export const INSTALL = `curl -fsSL ${GATEWAY}/install.sh |`
/** In PowerShell, which every Windows has. */
export const INSTALL_WINDOWS = `irm ${GATEWAY}/install.ps1 | iex`

type StepProps = { what: string; command: string }

/** Where it is installed already. */
const START: StepProps = {
  what: "Run this in a terminal",
  command: import.meta.env.DEV ? "bun run dev:node" : "vn",
}

/** Each is a way from nothing to a node that runs. In development `vn` may be an installed one, which this page does not ask. */
const STEPS: StepProps[] = import.meta.env.DEV
  ? [{ ...START, what: "Run this in a terminal, and leave it open" }]
  : [
      { what: "On a Mac or Linux, paste this into a terminal", command: `${INSTALL} sh` },
      { what: "On Windows, paste this into PowerShell", command: INSTALL_WINDOWS },
    ]

/** How this computer gets Veynode. `onlyStart`: how it starts again. */
export const InstallSteps = ({ onlyStart = false }: { onlyStart?: boolean }) => (
  <ul className="flex w-full flex-col gap-4">
    {(onlyStart ? [START] : STEPS).map(({ what, command }) => (
      <li key={command} className="flex flex-col gap-1.5">
        <p className="px-3 text-sm text-muted-foreground">{what}</p>
        <Terminal command={command} output="" />
      </li>
    ))}
  </ul>
)
