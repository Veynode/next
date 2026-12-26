import { createFileRoute } from "@tanstack/react-router"

import { ComputerSettingsPage } from "../features/settings/page"

export const Route = createFileRoute("/settings/computers/$computerId")({
  staticData: { page: { title: "Computer" } },
  component: ComputerSettingsPage,
})
