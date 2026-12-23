import { createFileRoute } from "@tanstack/react-router"

import { SettingsPartPage } from "../features/settings/page"

export const Route = createFileRoute("/settings/account")({
  staticData: { page: { title: "Account" } },
  component: () => <SettingsPartPage part="account" />,
})
