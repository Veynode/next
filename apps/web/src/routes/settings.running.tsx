import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

/** On a phone: see `pagesInSettings`. */
export const Route = createFileRoute("/settings/running")({
  staticData: { page: { title: "Running" } },
  component: later(async () => (await import("../features/running/RunningPage")).RunningPage, <WaitingPage />),
})
