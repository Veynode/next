import { Phone } from "./Phone";

/** A picture of the app on a phone, light or dark as the page is: only the one that is seen is fetched. */
export function PhonePicture({ shows, says }: { shows: string; says: string }) {
  return (
    <figure className="shot">
      <Phone>
        <div className="live tall">
          {["light", "dark"].map((theme) => (
            <img
              key={theme}
              className={theme}
              src={`/pictures/${theme}-phone-${shows}.webp`}
              alt={says}
              loading="lazy"
              decoding="async"
              width={390}
              height={844}
            />
          ))}
        </div>
      </Phone>
      <figcaption>{says}</figcaption>
    </figure>
  );
}
