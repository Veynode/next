import { createFileRoute } from "@tanstack/react-router"

import { RemoteControl } from "../features/desktop/page"

export const Route = createFileRoute("/settings/computers/$computerId")({
  staticData: { page: { title: "Remote control" } },
  component: RemoteControl,
})
