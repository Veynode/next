import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

export const Route = createFileRoute("/scheduled/$taskId")({
  staticData: { page: { title: "Task" } },
  component: later(async () => (await import("../features/scheduled/TaskPage")).TaskPage, <WaitingPage />),
})
