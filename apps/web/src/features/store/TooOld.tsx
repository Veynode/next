import { Terminal } from "@veynode/ui"

import { INSTALL, INSTALL_WINDOWS } from "../../shell/InstallSteps"

/** The page can be newer than the Veynode of every computer there is. The new one only runs once the old one has ended. */
export const TooOld = ({ name, to }: { name: string; to: string }) => (
  <div className="mx-auto flex min-h-full w-full max-w-lg flex-col justify-center gap-4">
    <p className="text-center text-sm max-md:text-base">
      Veynode on {name} is too old to {to}. Update it there
    </p>
    <Terminal command="npm install -g @veynode/cli && vn restart" output="" />
    <p className="px-3 text-sm text-muted-foreground">Or without npm</p>
    <Terminal command={`${INSTALL} sh && vn restart`} output="" />
    <p className="px-3 text-sm text-muted-foreground">On Windows, in PowerShell</p>
    <Terminal command={`${INSTALL_WINDOWS}; vn restart`} output="" />
  </div>
)
