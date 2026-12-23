import { queryOptions } from "@tanstack/react-query"

import type { Place } from "../../data/nodes"

/** What the system on that computer still wants before its screen can be shown. */
export const permissionsQuery = ({ id, node }: Place) =>
  queryOptions({
    queryKey: ["computer-use", id],
    queryFn: () => node.request("computer_use/status", {}),
  })
