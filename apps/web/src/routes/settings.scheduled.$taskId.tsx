import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

/** On a phone: see `pagesInSettings`. */
export const Route = createFileRoute("/settings/scheduled/$taskId")({
  staticData: { page: { title: "Task" } },
  component: later(async () => (await import("../features/scheduled/TaskPage")).TaskPage, <WaitingPage />),
})
