import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

export const Route = createFileRoute("/overview/s/$sessionId/bench")({
  staticData: { page: { title: "Bench", slot: "bench" } },
  component: later(async () => (await import("../features/bench/BenchPage")).BenchPage, <WaitingPage />),
})
