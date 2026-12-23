import { Spinner } from "@veynode/ui"

import { later, WaitingPage } from "../../shell/later"

const DesktopTab = later(
  async () => (await import("./DesktopTab")).DesktopTab,
  <div className="grid flex-1 place-items-center">
    <Spinner />
  </div>,
)

/** The page of both routes to a bench. The bench is a layer below this feature, so its tab with a screen comes from here. */
export const Bench = later(
  async () => {
    const { BenchPage } = await import("../bench/BenchPage")
    return () => <BenchPage Desktop={DesktopTab} />
  },
  <WaitingPage />,
)

/** The page of both routes to Global, for the same reason. */
export const Global = later(
  async () => {
    const { GlobalPage } = await import("../bench/GlobalPage")
    return () => <GlobalPage Desktop={DesktopTab} />
  },
  <WaitingPage />,
)
