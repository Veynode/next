import { createFileRoute } from "@tanstack/react-router"

import { ChatsPage } from "../features/chats/ChatsPage"

export const Route = createFileRoute("/")({
  staticData: { page: { root: true, slot: "list", title: "Chats" } },
  component: ChatsPage,
})
