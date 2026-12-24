const LOOKS = { asks: "bg-(--waiting)", failed: "bg-destructive", new: "bg-primary" }
const WORDS = { asks: "Needs you", failed: "Something went wrong", new: "New" }

/** Something waits for the person, went wrong, or is new. */
export function Dot({ look, className = "" }: { look: keyof typeof LOOKS; className?: string }) {
  return (
    <span className={`size-2 flex-none rounded-full ${LOOKS[look]} ${className}`} role="img" aria-label={WORDS[look]} />
  )
}
