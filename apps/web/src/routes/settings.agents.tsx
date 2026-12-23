import { createFileRoute } from "@tanstack/react-router"

import { SettingsPartPage } from "../features/settings/page"

export const Route = createFileRoute("/settings/agents")({
  staticData: { page: { title: "Agents" } },
  component: () => <SettingsPartPage part="agents" />,
})
