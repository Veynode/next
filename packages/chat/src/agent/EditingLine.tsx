import { PencilIcon, XIcon } from "lucide-react"

/** On the shelf over the composer, while that has a message in it that was sent already. */
export function EditingLine({ onCancel }: { onCancel: () => void }) {
  return (
    <>
      <PencilIcon aria-hidden className="size-4 flex-none" />
      <span role="status" className="min-w-0 flex-1 truncate">
        <b className="font-medium text-foreground">Editing</b> · Files stay as they are
      </span>
      <button
        type="button"
        data-slot="editing-end"
        aria-label="Stop editing"
        // The keyboard of a phone stays.
        onMouseDown={(event) => event.preventDefault()}
        onClick={onCancel}
      >
        <XIcon aria-hidden />
      </button>
    </>
  )
}
