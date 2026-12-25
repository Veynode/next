/** What is the same on two devices, for the person to compare before they let one in. */
export const DeviceWord = ({ children }: { children: string }) => (
  <code className="w-full max-w-sm rounded-xl bg-muted px-2 py-4 text-center font-mono text-xl font-semibold">
    {children}
  </code>
)
