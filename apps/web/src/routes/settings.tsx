import { createFileRoute } from "@tanstack/react-router"

import { SettingsPage } from "../features/settings/page"

export const Route = createFileRoute("/settings")({
  staticData: { page: { title: "Settings" } },
  component: SettingsPage,
})
