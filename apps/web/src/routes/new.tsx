import { createFileRoute } from "@tanstack/react-router"

import { later, WaitingPage } from "../shell/later"

export const Route = createFileRoute("/new")({
  staticData: { page: { title: "New" } },
  component: later(async () => (await import("../features/chats/NewChatPage")).NewChatPage, <WaitingPage />),
})
