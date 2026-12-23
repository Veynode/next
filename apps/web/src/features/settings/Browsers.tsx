import { useMutation } from "@tanstack/react-query"
import { DropdownMenuItem } from "@veynode/ui"
import { GlobeIcon } from "lucide-react"

import { useNode, useOwnName } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { Row, RowActions, Rows } from "./Rows"

/** The browsers that this computer lets in from anywhere. Only its own pages hear of them. */
export function Browsers() {
  const known = useNode().browsers?.known ?? []
  const own = useOwnName().name
  const remove = useMutation(nodeMutation("browser/remove"))
  if (known.length === 0) return null
  const title = `Browsers that may control ${own}`
  return (
    <section aria-label={title} className="flex flex-col gap-1.5">
      <h3 className="truncate px-3 text-sm font-medium max-md:text-base">{title}</h3>
      <Rows>
        {known.map(({ id, name, online }) => (
          <Row key={id} icon={<GlobeIcon className="size-5" />} name={name} detail={online && "Connected"}>
            <RowActions of={name}>
              <DropdownMenuItem variant="destructive" onClick={() => remove.mutate({ id })}>
                Remove
              </DropdownMenuItem>
            </RowActions>
          </Row>
        ))}
      </Rows>
    </section>
  )
}
