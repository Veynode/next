/** The website's copy only: the page itself, and no picture of it. */
export function RemotePage({
  drawn: { height, scale },
}: {
  page: unknown;
  drawn: { height: number; scale: number };
  active: boolean;
}) {
  return (
    <iframe
      title="Tidebook"
      src={`${import.meta.env.BASE_URL}tide`}
      ref={(frame) => void (frame && ((window as any).__page = frame))}
      style={{
        position: "absolute",
        inset: 0,
        width: `${100 / scale}%`,
        height: scale === 1 ? "100%" : height,
        scale: String(scale),
        transformOrigin: "0 0",
        border: 0,
      }}
    />
  );
}
