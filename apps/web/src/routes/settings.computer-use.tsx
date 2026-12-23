import { createFileRoute } from "@tanstack/react-router"

import { SettingsPartPage } from "../features/settings/page"

export const Route = createFileRoute("/settings/computer-use")({
  staticData: { page: { title: "Computer use" } },
  component: () => <SettingsPartPage part="computer-use" />,
})
