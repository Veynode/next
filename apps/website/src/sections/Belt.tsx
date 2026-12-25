import { Sticker, type StickerName } from "../parts/Sticker";

const ROWS: StickerName[][] = [
  "ts python rust go swift kotlin tsx java ruby css database html php markdown",
  "folder camera cloud workflow gear picture calendar hourglass plug key store cards table shell",
].map((row) => row.split(" ") as StickerName[]);

/** Two rows of stickers that go past each other with the scroll. Each is there twice, so that none ends. */
export function Belt() {
  return (
    <div className="belt" aria-hidden="true">
      {ROWS.map((row) => (
        <div key={row[0]}>
          {[...row, ...row].map((name, n) => (
            <Sticker key={n} name={name} />
          ))}
        </div>
      ))}
    </div>
  );
}
