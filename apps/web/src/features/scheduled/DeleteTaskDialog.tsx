import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"
import { useState } from "react"

import { useNodes } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { scheduledOn } from "../../shell/scheduled"

/** Asks before a task is deleted. */
export const DeleteTaskDialog: OverlayComponent = ({ overlay, close }) => {
  const navigator = useAppNavigator()
  const { places } = useNodes()
  const found = scheduledOn(places).find(({ task }) => task.id === overlay.param)
  // It is still named while the dialog leaves.
  const [last, setLast] = useState(found)
  if (found && found !== last && found.task !== last?.task) setLast(found)
  const remove = useMutation({
    ...nodeMutation("scheduled/remove", last?.place.node),
    onSuccess: () => {
      close()
      const page = navigator.getState().stack.find((entry) => entry.params.taskId === overlay.param)
      if (page) navigator.up({ from: page })
    },
  })
  if (!last)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">This task was deleted</DialogTitle>
      </DialogHeader>
    )
  return (
    <>
      <DialogHeader>
        <DialogTitle className="line-clamp-2 leading-normal wrap-anywhere">Delete “{last.task.name}”?</DialogTitle>
        <DialogDescription>
          What came of it goes too, but for the chats that you went on with. This cannot be undone.
        </DialogDescription>
      </DialogHeader>
      <DialogAnswers>
        <Button
          variant="destructive"
          size="lg"
          disabled={remove.isPending}
          onClick={() => remove.mutate({ id: last.task.id })}
        >
          Delete
        </Button>
      </DialogAnswers>
    </>
  )
}
