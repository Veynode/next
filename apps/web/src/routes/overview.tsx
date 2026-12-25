import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

export const Route = createFileRoute("/overview")({
  staticData: { page: { title: "Overview" } },
  component: later(async () => (await import("../features/overview/OverviewPage")).OverviewPage, <WaitingPage />),
})
