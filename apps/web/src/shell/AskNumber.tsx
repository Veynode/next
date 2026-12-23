/** The number that a browser and the computer it asks both show, for a person to compare: "482 913". */
export const AskNumber = ({ number }: { number: string }) => (
  <p className="text-center text-4xl font-semibold tracking-wide tabular-nums">
    {number.slice(0, 3)} {number.slice(3)}
  </p>
)
