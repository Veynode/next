import { createFileRoute } from "@tanstack/react-router"

import { SettingsPartPage } from "../features/settings/page"

export const Route = createFileRoute("/settings/appearance")({
  staticData: { page: { title: "Appearance" } },
  component: () => <SettingsPartPage part="appearance" />,
})
