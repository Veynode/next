import { createFileRoute } from "@tanstack/react-router"

import { SettingsPartPage } from "../features/settings/page"

export const Route = createFileRoute("/settings/notifications")({
  staticData: { page: { title: "Notifications" } },
  component: () => <SettingsPartPage part="notifications" />,
})
