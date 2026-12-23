import { createFileRoute } from "@tanstack/react-router"

import { SettingsPartPage } from "../features/settings/page"

export const Route = createFileRoute("/settings/computers")({
  staticData: { page: { title: "Computers" } },
  component: () => <SettingsPartPage part="computers" />,
})
