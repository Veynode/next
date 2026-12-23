import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

export const Route = createFileRoute("/overview/s/$sessionId")({
  staticData: { page: { title: "Chat" } },
  component: later(async () => (await import("../features/agents/SessionPage")).SessionPage, <WaitingPage />),
})
