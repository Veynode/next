import { createFileRoute } from "@tanstack/react-router"

import { Global } from "../features/desktop/bench"

export const Route = createFileRoute("/tabs")({
  staticData: { page: { title: "Tabs" } },
  component: Global,
})
