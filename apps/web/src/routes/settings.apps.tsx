import { createFileRoute } from "@tanstack/react-router"

import { SettingsPartPage } from "../features/settings/page"

export const Route = createFileRoute("/settings/apps")({
  staticData: { page: { title: "MCP Apps" } },
  component: () => <SettingsPartPage part="apps" />,
})
