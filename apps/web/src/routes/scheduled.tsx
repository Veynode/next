import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

export const Route = createFileRoute("/scheduled")({
  staticData: { page: { title: "Scheduled" } },
  component: later(async () => (await import("../features/scheduled/ScheduledPage")).ScheduledPage, <WaitingPage />),
})
