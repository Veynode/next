import { createFileRoute } from "@tanstack/react-router"

import { RemoteControl } from "../features/desktop/page"

export const Route = createFileRoute("/computers/$computerId")({
  staticData: { page: { title: "Remote control" } },
  component: RemoteControl,
})
