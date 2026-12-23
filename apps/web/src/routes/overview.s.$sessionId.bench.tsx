import { createFileRoute } from "@tanstack/react-router"

import { Bench } from "../features/desktop/bench"

export const Route = createFileRoute("/overview/s/$sessionId/bench")({
  staticData: { page: { title: "Bench", slot: "bench" } },
  component: Bench,
})
