import { useIsMutating, useMutation } from "@tanstack/react-query"

import type { StoreApp } from "@veynode/protocol"

import { type Place, placeKey } from "../../data/nodes"
import { configOf } from "./apps"

/** Adds the server of an App to that computer. The node tells when it is there, and how it is. */
export function useInstallApp(app: StoreApp, place: Place) {
  const mutationKey = ["app-install", placeKey(place), app.id]
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: async () => {
      // One of this name may be on its way out.
      await place.node.settle()
      return await place.node.request("server/add", { name: app.name, config: configOf(app) })
    },
  })
  return { install: () => mutate(), isInstalling: useIsMutating({ mutationKey }) > 0 }
}
