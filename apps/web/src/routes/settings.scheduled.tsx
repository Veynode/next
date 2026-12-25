import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

/** On a phone: see `pagesInSettings`. */
export const Route = createFileRoute("/settings/scheduled")({
  staticData: { page: { title: "Scheduled" } },
  component: later(async () => (await import("../features/scheduled/ScheduledPage")).ScheduledPage, <WaitingPage />),
})
