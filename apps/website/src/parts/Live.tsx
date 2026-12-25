type Props = {
  /** Its name in scene/frames.ts. */
  id: "bench" | "bench-phone" | "overview" | "hand" | "pwa" | "apps" | "across";
  shows: string;
  label: string;
  isPhone?: boolean;
};

/** A place for the app itself: scene/frames.ts puts its picture there, and the app over it when it is near. */
export function Live({ id, shows, label, isPhone = false }: Props) {
  return (
    <div
      className={`live ${isPhone ? "tall" : "wide"}`}
      data-live={id}
      data-key={shows}
      aria-label={label}
      role="group"
    >
      <img alt="" loading="lazy" decoding="async" width={isPhone ? 390 : 1440} height={isPhone ? 844 : 900} />
    </div>
  );
}
