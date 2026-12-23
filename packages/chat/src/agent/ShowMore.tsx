/** Under a long text in a message. */
export function ShowMore({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      data-slot="show-more"
      aria-expanded={open}
      className="block pt-1.5 font-semibold underline-offset-4 hover:underline"
      onClick={() => onOpenChange(!open)}
    >
      {open ? "Show less" : "Show more"}
    </button>
  )
}
