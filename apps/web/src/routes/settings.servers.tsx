import { createFileRoute } from "@tanstack/react-router"

import { SettingsPartPage } from "../features/settings/page"

export const Route = createFileRoute("/settings/servers")({
  staticData: { page: { title: "MCP servers" } },
  component: () => <SettingsPartPage part="servers" />,
})
