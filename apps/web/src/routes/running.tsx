import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

export const Route = createFileRoute("/running")({
  staticData: { page: { title: "Running" } },
  component: later(async () => (await import("../features/running/RunningPage")).RunningPage, <WaitingPage />),
})
