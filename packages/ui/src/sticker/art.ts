/**
 * Sticker icons. A sticker is a coloured body with a darker bottom band, a small white shine and
 * round ink marks, wrapped in a thick white outline, a soft drop shadow, a diagonal gloss and a
 * 4-6deg tilt. Below STICKER_MIN_SIZE it is drawn flat.
 */

import { type FileKind, fileMarks } from "./files"

export type Paint = [body: string, shade: string, light: string, ink: string]

export const paints = {
  blue: ["#328cff", "#1f6fe0", "#bcd8ff", "#fff"],
  teal: ["#20bdb0", "#149c91", "#a8ebe5", "#fff"],
  green: ["#00c879", "#00a562", "#a3f0cc", "#fff"],
  yellow: ["#ffb337", "#e8931a", "#ffd596", "#3a2800"],
  orange: ["#ff7a18", "#e25f00", "#ffc49a", "#fff"],
  pink: ["#f653b5", "#d83a98", "#ffc2e6", "#fff"],
  purple: ["#a576ff", "#8454ea", "#d2c0ff", "#fff"],
  black: ["#3a3f4a", "#23262e", "#8b92a0", "#fff"],
  /** For places in the app, which stay quieter than the things in it. */
  steel: ["#7c9ccb", "#6485b8", "#d3e0f3", "#fff"],
  slate: ["#5d6880", "#4a556c", "#b4bfd2", "#fff"],
  sage: ["#6fae93", "#549479", "#cfe6db", "#fff"],
  mauve: ["#9d8dcb", "#7f6eb0", "#ddd5f1", "#fff"],
  lagoon: ["#5aa9b0", "#418f97", "#cce6e8", "#fff"],
  clay: ["#d98a6c", "#c07253", "#f5d6c8", "#fff"],
  sand: ["#e3b45c", "#cc9a40", "#eccb88", "#fff"],
} satisfies Record<string, Paint>

export type StickerColor = keyof typeof paints
/** Those a person can give an icon of theirs. The rest are the app's own. */
export const colorChoices = (Object.keys(paints) as StickerColor[]).filter(
  (color) => color !== "lagoon" && color !== "clay" && color !== "sand",
)

/** Below this a sticker is drawn flat: no outline, shadow or tilt. */
export const STICKER_MIN_SIZE = 24
/**
 * `size="row"`, in a row of a list. A sticker has air and an outline around its drawing, which is then about as large as
 * what has none, such as an agent's mark.
 */
export const ROW_STICKER = 38
export const ROW_MARK = 28
const BEZEL = "#2b2f39"

const pill = (x: number, y: number, w = 9, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="2.6" rx="1.3" fill="#fff" opacity=".6" ${extra}/>`
const line = (d: string, ink: string) =>
  `<path d="${d}" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`

/** As `pill`, along an edge that is not straight. */
const shine = (d: string) =>
  `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.8" stroke-linecap="round"/>`

const PAGE = "M16 7h22l14 14v30a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6V13a6 6 0 0 1 6-6Z"
const page =
  (marks: (ink: string, light: string) => string) =>
  ([body, shade, light, ink]: Paint) =>
    `<path d="${PAGE}" fill="${body}"/>` +
    `<path d="M10 46h42v5a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6Z" fill="${shade}"/>` +
    `<path d="M38 7v9a5 5 0 0 0 5 5h9Z" fill="${light}"/>` +
    pill(15, 12) +
    marks(ink, light)
const WINDOW = "M14 11h36a7 7 0 0 1 7 7v28a7 7 0 0 1-7 7H14a7 7 0 0 1-7-7V18a7 7 0 0 1 7-7Z"
const FOLDER = "M13 12h12a5 5 0 0 1 3.9 1.9L32 18h19a6 6 0 0 1 6 6v22a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6Z"
const CALENDAR = "M14 12h36a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6Z"
const CAMERA =
  "M25 13h14a5 5 0 0 1 4.3 2.4L46 20h4a7 7 0 0 1 7 7v19a7 7 0 0 1-7 7H14a7 7 0 0 1-7-7V27a7 7 0 0 1 7-7h4l2.7-4.6A5 5 0 0 1 25 13Z"
const CARDS =
  "M20 8h30a6 6 0 0 1 6 6v28a6 6 0 0 1-6 6v2a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V22a6 6 0 0 1 6-6v-2a6 6 0 0 1 6-6Z"
const GEAR =
  "M24.6 14.1Q26.8 13.2 27.1 10.6L27.3 9Q27.6 6.4 30.2 6.4L33.8 6.4Q36.4 6.4 36.7 9L36.9 10.6Q37.2 13.2 39.4 14.1L39.4 14.1Q41.6 15 43.7 13.4L45 12.4Q47 10.8 48.8 12.6L51.4 15.2Q53.2 17 51.6 19L50.6 20.3Q49 22.4 49.9 24.6L49.9 24.6Q50.8 26.8 53.4 27.1L55 27.3Q57.6 27.6 57.6 30.2L57.6 33.8Q57.6 36.4 55 36.7L53.4 36.9Q50.8 37.2 49.9 39.4L49.9 39.4Q49 41.6 50.6 43.7L51.6 45Q53.2 47 51.4 48.8L48.8 51.4Q47 53.2 45 51.6L43.7 50.6Q41.6 49 39.4 49.9L39.4 49.9Q37.2 50.8 36.9 53.4L36.7 55Q36.4 57.6 33.8 57.6L30.2 57.6Q27.6 57.6 27.3 55L27.1 53.4Q26.8 50.8 24.6 49.9L24.6 49.9Q22.4 49 20.3 50.6L19 51.6Q17 53.2 15.2 51.4L12.6 48.8Q10.8 47 12.4 45L13.4 43.7Q15 41.6 14.1 39.4L14.1 39.4Q13.2 37.2 10.6 36.9L9 36.7Q6.4 36.4 6.4 33.8L6.4 30.2Q6.4 27.6 9 27.3L10.6 27.1Q13.2 26.8 14.1 24.6L14.1 24.6Q15 22.4 13.4 20.3L12.4 19Q10.8 17 12.6 15.2L15.2 12.6Q17 10.8 19 12.4L20.3 13.4Q22.4 15 24.6 14.1Z"
const HOME =
  "M28.4 9.4a5.5 5.5 0 0 1 7.2 0L55 26.5a4 4 0 0 1-2.6 7H51V48a8 8 0 0 1-8 8H21a8 8 0 0 1-8-8V33.5h-1.4a4 4 0 0 1-2.6-7Z"
const BUBBLE =
  "M18 10h28a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10H30l-10 8.5a2 2 0 0 1-3.3-1.5V48A10 10 0 0 1 8 38V20a10 10 0 0 1 10-10Z"
const CLOUD = "M20 49a12.5 12.5 0 0 1-2-24.8A15.5 15.5 0 0 1 47.3 21 14 14 0 0 1 45 49Z"
const DISC = "M32 8a24 24 0 0 1 0 48a24 24 0 0 1 0-48Z"
const MINI = "M14 20h36a9 9 0 0 1 9 9v10a9 9 0 0 1-9 9H14a9 9 0 0 1-9-9V29a9 9 0 0 1 9-9Z"
const CHIP = "M19 10h26a9 9 0 0 1 9 9v26a9 9 0 0 1-9 9H19a9 9 0 0 1-9-9V19a9 9 0 0 1 9-9Z"
const BUG = "M32 8a11 11 0 0 1 11 10a17 17 0 0 1 6 13v8a17 17 0 0 1-34 0v-8a17 17 0 0 1 6-13A11 11 0 0 1 32 8Z"
const LEGS = "M17 27l-8-5 M15 38H6 M18 48l-7 5 M47 27l8-5 M49 38h9 M46 48l7 5"
const LEGS_SIL = "M9 20l9 6v24l-9 4-2-4 5-4v-6H5v-6h7v-6l-5-4Z M55 20l-9 6v24l9 4 2-4-5-4v-6h7v-6h-7v-6l5-4Z"
const ROCKET = "M32 5c9 6 13 15 13 25v14H19V30c0-10 4-19 13-25Z"
const FINS = "M45 30l8 9a4 4 0 0 1 1 3v9l-12-6H22l-12 6v-9a4 4 0 0 1 1-3l8-9Z"
const PALETTE = "M32 9c14 0 25 9 25 21 0 8-6 12-13 12h-5c-4 0-5 3-3.5 6 2 4 0 8-5 8C17 56 7 46 7 33 7 19 18 9 32 9Z"
const SHIELD =
  "M29.5 7.8a6 6 0 0 1 5 0L50 14a5 5 0 0 1 3 4.6V31c0 12-8 20-18.5 25a6 6 0 0 1-5 0C19 51 11 43 11 31V18.6A5 5 0 0 1 14 14Z"
const PHONE = "M22 6h20a7 7 0 0 1 7 7v38a7 7 0 0 1-7 7H22a7 7 0 0 1-7-7V13a7 7 0 0 1 7-7Z"
const FILM = "M13 12h38a6 6 0 0 1 6 6v28a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6Z"
const FLASK = "M24 7h16a3 3 0 0 1 1 5.8V25l12 21a7 7 0 0 1-6 10.5H17A7 7 0 0 1 11 46l12-21V12.8A3 3 0 0 1 24 7Z"
const BOOK = "M17 8h31a5 5 0 0 1 5 5v38a5 5 0 0 1-5 5H17a7 7 0 0 1-7-7V15a7 7 0 0 1 7-7Z"
const WRENCH = "M44.5 7.5a15 15 0 0 0-17 20.5L9.5 46a6.4 6.4 0 0 0 9 9l18-18a15 15 0 0 0 20.5-17l-8.5 8.5-9-2.5-2.5-9Z"
const GAUGE =
  "M32 12a25 25 0 0 1 25 25 24 24 0 0 1-4 13 5 5 0 0 1-4 2H15a5 5 0 0 1-4-2A24 24 0 0 1 7 37a25 25 0 0 1 25-25Z"
const GAMEPAD =
  "M20 17h24a14 14 0 0 1 13.6 10.8l3 13.2a8 8 0 0 1-14 7L42 43H22l-4.6 5a8 8 0 0 1-14-7l3-13.2A14 14 0 0 1 20 17Z"

const FOUR =
  "M28 11Q31 7 36 7L42.5 7Q47.5 7 47.5 12L47.5 35Q47.5 37 49.5 37L52 37Q56 37 56 41L56 45.5Q56 49.5 52 49.5L49.5 49.5Q47.5 49.5 47.5 51.5L47.5 53.8Q47.5 58 43 58L38 58Q33.5 58 33.5 53.8L33.5 51.5Q33.5 49.5 31.5 49.5L13 49.5Q8 49.5 8 44.5L8 43Q8 38 11 34ZM32.3 37Q33.5 37 33.5 35.8L33.5 23.1Q33.5 21.5 32.6 22.8L23.4 35.7Q22.5 37 24.1 37Z"

const BAG =
  "M14 20h6v-2a12 12 0 0 1 24 0v2h6a4 4 0 0 1 4 3.7l2 25.8a6 6 0 0 1-6 6.5H14a6 6 0 0 1-6-6.5l2-25.8A4 4 0 0 1 14 20Z"
const SUN =
  "M26.5 14a12.5 12.5 0 0 1 0 25a12.5 12.5 0 0 1 0-25ZM23.9 44.5A2.6 2.6 0 0 1 29.1 44.5L29.1 47A2.6 2.6 0 0 1 23.9 47ZM11.9 37.4A2.6 2.6 0 0 1 15.6 41.1L13.8 42.8A2.6 2.6 0 0 1 10.2 39.2ZM8.5 23.9A2.6 2.6 0 0 1 8.5 29.1L6 29.1A2.6 2.6 0 0 1 6 23.9ZM15.6 11.9A2.6 2.6 0 0 1 11.9 15.6L10.2 13.8A2.6 2.6 0 0 1 13.8 10.2ZM29.1 8.5A2.6 2.6 0 0 1 23.9 8.5L23.9 6A2.6 2.6 0 0 1 29.1 6ZM41.1 15.6A2.6 2.6 0 0 1 37.4 11.9L39.2 10.2A2.6 2.6 0 0 1 42.8 13.8Z"
const MOON = "M42.5 28.5a2.2 2.2 0 0 1 2.7 2.9a11 11 0 0 0 11.5 14.8a2.2 2.2 0 0 1 1.8 3.5A17 17 0 1 1 42.5 28.5Z"
const BELL_CUP =
  "M32 6a4.5 4.5 0 0 1 4.5 4.5v.8C44.5 13.2 49.5 20 49.5 28.5c0 7.5 1.8 11 5 14.2a3.7 3.7 0 0 1-2.6 6.3H12.1a3.7 3.7 0 0 1-2.6-6.3c3.2-3.2 5-6.7 5-14.2c0-8.5 5-15.3 13-17.2v-.8A4.5 4.5 0 0 1 32 6Z"
const BELL =
  "M32 6a4.5 4.5 0 0 1 4.5 4.5v.8C44.5 13.2 49.5 20 49.5 28.5c0 7.5 1.8 11 5 14.2a3.7 3.7 0 0 1-2.6 6.3H40.5a8.5 8.5 0 0 1-17 0H12.1a3.7 3.7 0 0 1-2.6-6.3c3.2-3.2 5-6.7 5-14.2c0-8.5 5-15.3 13-17.2v-.8A4.5 4.5 0 0 1 32 6Z"
const ROBOT =
  "M20 17h9.5v-4.2a4.5 4.5 0 1 1 5 0V17H44a10 10 0 0 1 10 10v2h.5a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H54v1a10 10 0 0 1-10 10H20a10 10 0 0 1-10-10v-1h-.5a4 4 0 0 1-4-4v-7a4 4 0 0 1 4-4h.5v-2a10 10 0 0 1 10-10Z"
const LENS = "M27 7a19.5 19.5 0 0 1 0 39a19.5 19.5 0 0 1 0-39Z"
const HANDLE = "M44.2 36.4L55.4 47.6A5.5 5.5 0 0 1 47.6 55.4L36.4 44.2Z"
const POINTER =
  "M8.6 15.8A5.5 5.5 0 0 1 15.8 8.6L51.8 22.8A5 5 0 0 1 52.1 32L39.5 38A3 3 0 0 0 38 39.5L32 52.1A5 5 0 0 1 22.8 51.8Z"

export type Drawing = { tilt: number; sil: string; art: (p: Paint) => string }

const filesTo = <Of>(of: (mark: (typeof fileMarks)[FileKind], nth: number) => Of) =>
  Object.fromEntries(Object.entries(fileMarks).map(([kind, mark], nth) => [kind, of(mark, nth)])) as Record<
    FileKind,
    Of
  >

export const drawings = {
  ...filesTo(({ marks }, nth): Drawing => ({ tilt: nth % 2 ? 5 : -5, sil: PAGE, art: page(marks) })),
  search: {
    tilt: -4,
    sil: LENS + HANDLE,
    art: ([m, s, l]) =>
      `<path d="${HANDLE}" fill="${s}"/><path d="${LENS}" fill="${m}"/>` +
      `<path d="M27 46A19.5 19.5 0 0 0 46.2 30H7.8A19.5 19.5 0 0 0 27 46Z" fill="${s}"/>` +
      `<circle cx="27" cy="26.5" r="12.5" fill="${l}"/>` +
      `<path d="M15.8 32a12.5 12.5 0 0 0 22.4 0Z" fill="#fff" opacity=".35"/>` +
      shine("M19 24.5a8.4 8.4 0 0 1 6-6"),
  },
  laptop: {
    tilt: -6,
    sil: "M16 13h32a4 4 0 0 1 4 4v23h5v3a5 5 0 0 1-5 5H12a5 5 0 0 1-5-5v-3h5V17a4 4 0 0 1 4-4Z",
    art: ([m, s]) =>
      `<path d="M16 13h32a4 4 0 0 1 4 4v23H12V17a4 4 0 0 1 4-4Z" fill="${BEZEL}"/>` +
      `<rect x="15.5" y="16.5" width="33" height="20.5" rx="2" fill="${m}"/>` +
      `<path d="M48.5 21v16h-24Z" fill="${s}"/>${pill(19, 20, 8)}` +
      `<path d="M7 40h50v3a5 5 0 0 1-5 5H12a5 5 0 0 1-5-5Z" fill="#dfe3e9"/>` +
      `<path d="M7 44h50a5 5 0 0 1-5 4H12a5 5 0 0 1-5-4Z" fill="#b9bfc9"/>` +
      `<path d="M26 40h12v1a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2Z" fill="#9aa1ad"/>`,
  },
  monitor: {
    tilt: 5,
    sil: "M12 9h40a5 5 0 0 1 5 5v25a5 5 0 0 1-5 5H38l1.5 7H44a2 2 0 0 1 0 4H20a2 2 0 0 1 0-4h4.5l1.5-7H12a5 5 0 0 1-5-5V14a5 5 0 0 1 5-5Z",
    art: ([m, s]) =>
      `<path d="M26 43h12l2 9h4a2 2 0 0 1 0 4H20a2 2 0 0 1 0-4h4Z" fill="#c9ced6"/>` +
      `<path d="M18 54h28a2 2 0 0 1-2 2H20a2 2 0 0 1-2-2Z" fill="#a6adb9"/>` +
      `<rect x="7" y="9" width="50" height="35" rx="5" fill="${BEZEL}"/>` +
      `<rect x="10.5" y="12.5" width="43" height="24" rx="2.5" fill="${m}"/>` +
      `<path d="M53.5 18v18.5h-27Z" fill="${s}"/>${pill(14, 16)}` +
      `<circle cx="32" cy="40.3" r="1.3" fill="#8b92a0"/>`,
  },
  server: {
    tilt: 4,
    sil: "M15 7h34a6 6 0 0 1 6 6v38a6 6 0 0 1-6 6H15a6 6 0 0 1-6-6V13a6 6 0 0 1 6-6Z",
    art: ([m, s, l, ink]) =>
      `<rect x="9" y="7" width="46" height="50" rx="6" fill="${m}"/>` +
      [12, 27, 42]
        .map(
          (y) =>
            `<rect x="13" y="${y}" width="38" height="11" rx="3.5" fill="${s}"/>` +
            `<circle cx="19" cy="${y + 5.5}" r="2" fill="${ink}"/>` +
            `<path d="M29 ${y + 5.5}h16" stroke="${l}" stroke-width="2.4" stroke-linecap="round"/>`,
        )
        .join(""),
  },
  mini: {
    tilt: -4,
    sil: MINI,
    art: ([m, s, l, ink]) =>
      `<path d="${MINI}" fill="${m}"/><path d="M5 36h54v3a9 9 0 0 1-9 9H14a9 9 0 0 1-9-9Z" fill="${s}"/>${pill(12, 25, 10)}` +
      `<circle cx="50" cy="42" r="2" fill="${ink}"/>` +
      `<path d="M13 42h14" stroke="${l}" stroke-width="2.4" stroke-linecap="round"/>`,
  },
  vm: {
    tilt: -5,
    sil: "M22 8h29a6 6 0 0 1 6 6v23a6 6 0 0 1-6 6h-3v6a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6V26a6 6 0 0 1 6-6h3v-6a6 6 0 0 1 6-6Z",
    art: ([m, s, l, ink]) =>
      `<rect x="16" y="8" width="41" height="35" rx="6" fill="${l}"/>` +
      `<rect x="7" y="20" width="41" height="35" rx="6" fill="${m}"/>` +
      `<path d="M7 26a6 6 0 0 1 6-6h29a6 6 0 0 1 6 6v4H7Z" fill="${s}"/>` +
      `<circle cx="13.5" cy="25" r="1.7" fill="#fff"/><circle cx="19" cy="25" r="1.7" fill="#fff"/>` +
      line("M15 38l5 4-5 4 M25 46h10", ink),
  },
  cpu: {
    tilt: -5,
    sil: CHIP,
    art: ([m, s, l]) =>
      `<path d="M24 10v44 M32 10v44 M40 10v44 M10 24h44 M10 32h44 M10 40h44" stroke="#9aa1ad" stroke-width="3.4"/>` +
      `<rect x="15" y="15" width="34" height="34" rx="7" fill="${m}"/>` +
      `<path d="M15 34h34v8a7 7 0 0 1-7 7H22a7 7 0 0 1-7-7Z" fill="${s}"/>` +
      `<rect x="24.5" y="24.5" width="15" height="15" rx="4" fill="${l}"/>${pill(19, 19, 8)}`,
  },
  folder: {
    tilt: -5,
    sil: FOLDER,
    art: ([m, s]) =>
      `<path d="${FOLDER}" fill="${s}"/><rect x="7" y="24" width="50" height="28" rx="6" fill="${m}"/>${pill(13, 29, 10)}`,
  },
  terminal: {
    tilt: -4,
    sil: WINDOW,
    art: ([m, s, , ink]) =>
      `<path d="${WINDOW}" fill="${m}"/><path d="M7 18a7 7 0 0 1 7-7h36a7 7 0 0 1 7 7v5H7Z" fill="${s}"/>` +
      `<circle cx="13.5" cy="17" r="1.7" fill="#fff"/><circle cx="19" cy="17" r="1.7" fill="#fff"/>` +
      line("M16 32l6 5-6 5", ink) +
      line("M28 43h11", ink),
  },
  cloud: {
    tilt: 6,
    sil: CLOUD,
    art: ([m, s, , ink]) =>
      `<path d="${CLOUD}" fill="${m}"/>` +
      `<path d="M8.6 41h49.6A14 14 0 0 1 45 49H20a12.5 12.5 0 0 1-11.4-8Z" fill="${s}"/>` +
      pill(24, 20, 9, 'transform="rotate(-25 28 21)"') +
      `<path d="M24 36h16" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>` +
      `<circle cx="24" cy="44.5" r="1.7" fill="${ink}"/><circle cx="30" cy="44.5" r="1.7" fill="${ink}"/>`,
  },
  globe: {
    tilt: 6,
    sil: DISC,
    art: ([m, s, , ink]) =>
      `<path d="${DISC}" fill="${m}"/><path d="M11.8 45a24 24 0 0 0 40.4 0Z" fill="${s}"/>` +
      `<path d="M6 32h52 M32 6.6a10.5 25.4 0 0 1 0 50.8a10.5 25.4 0 0 1 0-50.8Z" fill="none" stroke="${ink}" stroke-width="2.8"/>` +
      pill(15, 18, 8, 'transform="rotate(-48 19 19)"'),
  },
  doc: { tilt: -5, sil: PAGE, art: page((ink) => line("M18 27h18 M18 34h24 M18 41h14", ink)) },
  table: {
    tilt: 5,
    sil: PAGE,
    art: page(
      (ink) =>
        `<rect x="16.5" y="25.5" width="29" height="19" rx="2.5" fill="none" stroke="${ink}" stroke-width="3"/>` +
        line("M16.5 32h29 M16.5 38.5h29 M26 25.5v19", ink),
    ),
  },
  /** A photo. */
  picture: {
    tilt: 5,
    sil: WINDOW,
    art: ([body, shade, light]) =>
      `<path d="${WINDOW}" fill="${light}"/><circle cx="43" cy="23" r="5.5" fill="${paints.yellow[0]}"/>` +
      `<path d="M7 43L20.5 28.5a4 4 0 0 1 5.9 0L49 53H14a7 7 0 0 1-7-7Z" fill="${body}"/>` +
      `<path d="M27 53L40 38.5a4 4 0 0 1 5.9 0L56.8 47.5a7 7 0 0 1-6.8 5.5Z" fill="${shade}"/>`,
  },
  camera: {
    tilt: -5,
    sil: CAMERA,
    art: ([m, s, l, ink]) =>
      `<path d="${CAMERA}" fill="${m}"/><path d="M7 43h50v3a7 7 0 0 1-7 7H14a7 7 0 0 1-7-7Z" fill="${s}"/>${pill(13, 25, 6)}` +
      `<circle cx="32" cy="35.5" r="12" fill="${ink}"/><circle cx="32" cy="35.5" r="8" fill="${BEZEL}"/>` +
      `<circle cx="29" cy="32.5" r="2.6" fill="${l}"/><circle cx="50" cy="27" r="2" fill="${ink}"/>`,
  },
  calendar: {
    tilt: 4,
    sil: CALENDAR,
    art: ([body, shade, light, ink]) =>
      `<path d="${CALENDAR}" fill="${body}"/><path d="M8 18a6 6 0 0 1 6-6h36a6 6 0 0 1 6 6v6H8Z" fill="${shade}"/>` +
      `<rect x="18" y="8" width="4.5" height="10" rx="2.25" fill="${BEZEL}"/><rect x="41.5" y="8" width="4.5" height="10" rx="2.25" fill="${BEZEL}"/>` +
      `<g fill="${light}">${[15, 25, 35, 45].flatMap((x) => [30, 40].map((y) => `<rect x="${x - 0.5}" y="${y}" width="5" height="5" rx="1.5"/>`)).join("")}</g>` +
      `<circle cx="37" cy="42.5" r="5" fill="none" stroke="${ink}" stroke-width="2.5"/>`,
  },
  cards: {
    tilt: 6,
    sil: CARDS,
    art: ([body, shade, light, ink]) =>
      `<rect x="14" y="8" width="42" height="40" rx="6" fill="${light}"/><rect x="8" y="16" width="42" height="40" rx="6" fill="${body}"/>` +
      `<path d="M8 46h42v4a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6Z" fill="${shade}"/>${pill(13, 21)}${line("M17 33h20 M17 40h12", ink)}`,
  },
  /** The page of the tabs that belong to no chat. */
  tabs: {
    tilt: 4,
    sil: WINDOW,
    art: ([body, shade, light, ink]) =>
      `<path d="${WINDOW}" fill="${body}"/><path d="M7 18a7 7 0 0 1 7-7h36a7 7 0 0 1 7 7v8H7Z" fill="${shade}"/>` +
      `<path d="M12 26v-5a4.5 4.5 0 0 1 4.5-4.5h12A4.5 4.5 0 0 1 33 21v5Z" fill="${body}"/>` +
      `<rect x="37" y="18.5" width="14" height="5" rx="2.5" fill="${light}" opacity=".6"/>` +
      line("M17 35h22 M17 43h13", ink),
  },
  /** The overview, where the app opens. */
  home: {
    tilt: -5,
    sil: HOME,
    art: ([body, shade, , ink]) =>
      `<path d="${HOME}" fill="${body}"/><path d="M0 33.5L32 5l32 28.5Z" fill="${shade}"/>` +
      `<path d="M25 58V43a7 7 0 0 1 14 0v15Z" fill="${ink}"/>`,
  },
  /** A new chat. */
  newChat: {
    tilt: -4,
    sil: BUBBLE,
    art: ([body, shade, , ink]) =>
      `<path d="${BUBBLE}" fill="${body}"/><path d="M0 40h64v24H0Z" fill="${shade}"/>` +
      `<path d="M32 20v18 M23 29h18" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>`,
  },
  /** A branch that leaves the line it comes from. */
  git: {
    tilt: 5,
    sil: CHIP,
    art: ([body, shade, , ink]) =>
      `<path d="${CHIP}" fill="${body}"/><path d="M10 43h44v2a9 9 0 0 1-9 9H19a9 9 0 0 1-9-9Z" fill="${shade}"/>` +
      line("M24 22v20 M41 27c0 7-6 8-17 9", ink) +
      [
        [24, 20],
        [24, 44],
        [41, 24],
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${ink}"/>`)
        .join(""),
  },
  /** What there is to know of something. */
  info: {
    tilt: -5,
    sil: DISC,
    art: ([body, shade, , ink]) =>
      `<path d="${DISC}" fill="${body}"/><path d="M11.8 45a24 24 0 0 0 40.4 0Z" fill="${shade}"/>` +
      `<circle cx="32" cy="20.5" r="3.8" fill="${ink}"/><path d="M32 31v13" stroke="${ink}" stroke-width="6.4" stroke-linecap="round"/>`,
  },
  /** The figure, for the 404 of an address that has no page. */
  four: {
    tilt: -7,
    sil: FOUR,
    art: ([body, shade]) => `<path d="${FOUR}" fill="${body}"/><path d="M33.5 49.5h14V58h-14Z" fill="${shade}"/>`,
  },
  /** Settings. Round and toothed, so it is not taken for the board beside it. */
  gear: {
    tilt: 5,
    sil: GEAR,
    art: ([body, shade, , ink]) =>
      `<path d="${GEAR}" fill="${body}"/><circle cx="32" cy="32" r="14" fill="${shade}"/><circle cx="32" cy="32" r="7.5" fill="${ink}"/>`,
  },
  /** How the app looks: by day and by night. */
  daylight: {
    tilt: -4,
    sil: SUN + MOON,
    art: ([m, s]) =>
      `<path d="${SUN}" fill="${m}"/><path d="M15.2 32a12.5 12.5 0 0 0 22.6 0Z" fill="${s}"/>${shine("M19.5 25c.6-2.6 2.2-4.4 4.7-5.2")}` +
      `<path d="${MOON}" fill="${paints.slate[0]}" stroke="#fff" stroke-width="6" paint-order="stroke"/>` +
      `<path d="M28.2 49.5a17 17 0 0 0 30.3.1L58 46.5Z" fill="${paints.slate[1]}"/>`,
  },
  bell: {
    tilt: 7,
    sil: BELL,
    art: ([m, s, l]) =>
      `<circle cx="32" cy="49" r="8.5" fill="${l}"/><path d="${BELL_CUP}" fill="${m}"/>` +
      `<path d="M12.5 38.5h39c.8 1.6 1.8 2.9 3 4.2a3.7 3.7 0 0 1-2.6 6.3H12.1a3.7 3.7 0 0 1-2.6-6.3c1.2-1.3 2.2-2.6 3-4.2Z" fill="${s}"/>` +
      shine("M21.5 27c0-5 2.2-8.5 6-10"),
  },
  /** Somebody, as in the picture of an account. */
  person: {
    tilt: -5,
    sil: DISC,
    art: ([m, , l, ink]) =>
      `<path d="${DISC}" fill="${m}"/><path d="M13 58c0-11 8-18.5 19-18.5S51 47 51 58Z" fill="${ink}"/>` +
      `<path d="M13 58c.2-3 .9-5.7 2-8h34c1.1 2.3 1.8 5 2 8Z" fill="${l}"/><circle cx="32" cy="26" r="9.5" fill="${ink}"/>` +
      pill(16, 17, 8, 'transform="rotate(-45 20 18)"'),
  },
  /** An agent, whichever. */
  robot: {
    tilt: 5,
    sil: ROBOT,
    art: ([m, s, l, ink]) =>
      `<rect x="5.5" y="29" width="53" height="15" rx="4" fill="${s}"/><path d="M29.5 10h5v9h-5Z" fill="${s}"/><circle cx="32" cy="9" r="4.5" fill="${l}"/>` +
      `<rect x="10" y="17" width="44" height="38" rx="10" fill="${m}"/><path d="M10 45h44a10 10 0 0 1-10 10H20a10 10 0 0 1-10-10Z" fill="${s}"/>` +
      `<rect x="15.5" y="25" width="33" height="17.5" rx="7.5" fill="${BEZEL}"/>${pill(18, 20)}` +
      [22.5, 36.9].map((x) => `<rect x="${x}" y="29.5" width="4.6" height="8.5" rx="2.3" fill="${ink}"/>`).join(""),
  },
  /** The mouse pointer. */
  pointer: {
    tilt: 5,
    sil: POINTER,
    art: ([m, s]) =>
      `<path d="${POINTER}" fill="${m}"/><path d="M4 4L38.5 38.5L27 66H0Z" fill="${s}"/>${shine("M19 15.5l14 5.3")}`,
  },
  /** It is there again later: a limit. */
  hourglass: {
    tilt: 8,
    sil: "M17 7h30a4 4 0 0 1 0 8h-1v3c0 7-5 10-9 14c4 4 9 7 9 14v3h1a4 4 0 0 1 0 8H17a4 4 0 0 1 0-8h1v-3c0-7 5-10 9-14c-4-4-9-7-9-14v-3h-1a4 4 0 0 1 0-8Z",
    art: ([m, s, l]) =>
      `<path d="M18 11h28v7c0 7-5 10-9 14c4 4 9 7 9 14v7H18v-7c0-7 5-10 9-14c-4-4-9-7-9-14Z" fill="${l}"/>` +
      `<path d="M21.5 21h21c-1.5 4.5-6 7-8.5 10.5v8c4 2 9 4 9.5 9.5h-23c.5-5.5 5.5-7.5 9.5-9.5v-8c-2.5-3.5-7-6-8.5-10.5Z" fill="${s}"/>` +
      `<rect x="13" y="7" width="38" height="8" rx="4" fill="${m}"/><rect x="13" y="49" width="38" height="8" rx="4" fill="${m}"/>${pill(18, 9.5)}`,
  },
  /** No connection. */
  plug: {
    tilt: 14,
    sil: "M22 9.5a3.5 3.5 0 0 1 7 0V19h6V9.5a3.5 3.5 0 0 1 7 0V19h3a5 5 0 0 1 5 5v8a18 18 0 0 1-13 17.3V58H27v-8.7A18 18 0 0 1 14 32v-8a5 5 0 0 1 5-5h3Z",
    art: ([m, s, l, ink]) =>
      `<path d="M22 24V9.5a3.5 3.5 0 0 1 7 0V24Z M35 24V9.5a3.5 3.5 0 0 1 7 0V24Z" fill="${l}"/>` +
      `<path d="M27 44h10v16H27Z" fill="${s}"/>` +
      `<path d="M19 19h26a5 5 0 0 1 5 5v8a18 18 0 0 1-36 0v-8a5 5 0 0 1 5-5Z" fill="${m}"/>` +
      `<path d="M14.6 37h34.8a18 18 0 0 1-34.8 0Z" fill="${s}"/>${pill(19, 23)}` +
      `<path d="M34 26l-6 7h8l-6 7" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  /** A sign-in. */
  key: {
    tilt: 32,
    sil: "M32 5a15 15 0 0 1 5 29.2V40h6a2.5 2.5 0 0 1 2.5 2.5v3A2.5 2.5 0 0 1 43 48h-6v2h3a2.5 2.5 0 0 1 2.5 2.5v3A2.5 2.5 0 0 1 40 58H30a3 3 0 0 1-3-3V34.2A15 15 0 0 1 32 5Z",
    art: ([m, s, , ink]) =>
      `<path d="M32 5a15 15 0 0 1 5 29.2V40h6a2.5 2.5 0 0 1 2.5 2.5v3A2.5 2.5 0 0 1 43 48h-6v2h3a2.5 2.5 0 0 1 2.5 2.5v3A2.5 2.5 0 0 1 40 58H30a3 3 0 0 1-3-3V34.2A15 15 0 0 1 32 5Z" fill="${m}"/><path d="M33 34h16v26H33Z" fill="${s}"/><circle cx="32" cy="18" r="5.5" fill="${ink}"/>${pill(24, 10, 8, 'transform="rotate(-30 28 11)"')}`,
  },
  /** One hands its work to several. */
  workflow: {
    tilt: -5,
    sil: CHIP,
    art: ([m, s, , ink]) =>
      `<path d="${CHIP}" fill="${m}"/><path d="M10 43h44v2a9 9 0 0 1-9 9H19a9 9 0 0 1-9-9Z" fill="${s}"/>${pill(17, 14)}` +
      `<path d="M21 32h22 M21 32c11 0 9-12 21-12 M21 32c11 0 9 12 21 12" fill="none" stroke="${ink}" stroke-width="3.6" stroke-linecap="round"/>` +
      `<circle cx="20" cy="32" r="5.4" fill="${ink}"/><circle cx="43" cy="20" r="4.4" fill="${ink}"/><circle cx="44" cy="32" r="4.4" fill="${ink}"/><circle cx="43" cy="44" r="4.4" fill="${ink}"/>`,
  },
  store: {
    tilt: 5,
    sil: BAG,
    art: ([m, s, l, ink]) =>
      `<path d="M20 24v-6a12 12 0 0 1 24 0v6h-5v-6a7 7 0 0 0-14 0v6Z" fill="${l}"/>` +
      `<path d="M14 20h36a4 4 0 0 1 4 3.7l2 25.8a6 6 0 0 1-6 6.5H14a6 6 0 0 1-6-6.5l2-25.8A4 4 0 0 1 14 20Z" fill="${m}"/>` +
      `<path d="M8.3 46h47.4l.3 3.5a6 6 0 0 1-6 6.5H14a6 6 0 0 1-6-6.5Z" fill="${s}"/>${pill(15, 24)}` +
      line("M23 32a9 9 0 0 0 18 0", ink),
  },
  /** It was refused. */
  stop: {
    tilt: -5,
    sil: "M23.5 8h17a5 5 0 0 1 3.5 1.5L54.5 20a5 5 0 0 1 1.5 3.5v17a5 5 0 0 1-1.5 3.5L44 54.5a5 5 0 0 1-3.5 1.5h-17a5 5 0 0 1-3.5-1.5L9.5 44A5 5 0 0 1 8 40.5v-17A5 5 0 0 1 9.5 20L20 9.5A5 5 0 0 1 23.5 8Z",
    art: ([m, s, , ink]) =>
      `<path d="M23.5 8h17a5 5 0 0 1 3.5 1.5L54.5 20a5 5 0 0 1 1.5 3.5v17a5 5 0 0 1-1.5 3.5L44 54.5a5 5 0 0 1-3.5 1.5h-17a5 5 0 0 1-3.5-1.5L9.5 44A5 5 0 0 1 8 40.5v-17A5 5 0 0 1 9.5 20L20 9.5A5 5 0 0 1 23.5 8Z" fill="${m}"/><path d="M4 43h56v18H4Z" fill="${s}"/><rect x="18" y="27.5" width="28" height="8" rx="4" fill="${ink}"/>`,
  },
  /** What a folder can be about. The rest from here on is only for the person to choose. */
  bug: {
    tilt: -5,
    sil: `${BUG} ${LEGS_SIL}`,
    art: ([m, s, , ink]) =>
      `<path d="${LEGS}" stroke="${s}" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="${BUG}" fill="${m}"/><path d="M15 39h34a17 17 0 0 1-34 0Z" fill="${s}"/>` +
      `<path d="M21 18a11 11 0 0 1 22 0 17 17 0 0 1 3 4H18a17 17 0 0 1 3-4Z" fill="${BEZEL}"/>` +
      line("M32 25v28", ink) +
      `<circle cx="23.5" cy="36" r="3.6" fill="${ink}"/><circle cx="40.5" cy="36" r="3.6" fill="${ink}"/>`,
  },
  rocket: {
    tilt: 9,
    sil: `${ROCKET} ${FINS} M25 44h14l-3 11-4 5-4-5Z`,
    art: ([m, s, l]) =>
      `<path d="M25 44h14l-3 11-4 5-4-5Z" fill="#ffb337"/><path d="${FINS}" fill="${s}"/>` +
      `<path d="${ROCKET}" fill="#eef2f8"/><path d="M32 5c9 6 13 15 13 25v14H32Z" fill="${l}"/>` +
      `<path d="M32 5c5 3.3 8.5 7.6 10.7 12.5H21.3C23.5 12.6 27 8.3 32 5Z" fill="${m}"/>` +
      `<circle cx="32" cy="29" r="6.5" fill="${s}"/>`,
  },
  palette: {
    tilt: -5,
    sil: PALETTE,
    art: ([m, s]) =>
      `<path d="${PALETTE}" fill="${m}"/>` +
      `<path d="M7 33h1c2 12 11 18 22 18 4 0 6-1 6.5-2.5C38 53 35 56 30.5 56 17 56 7 46 7 33Z" fill="${s}"/>` +
      `<circle cx="18" cy="31" r="4.5" fill="#f0443e"/><circle cx="26" cy="20" r="4.5" fill="#fff"/>` +
      `<circle cx="39" cy="20" r="4.5" fill="#328cff"/><circle cx="47.5" cy="30" r="4.5" fill="#8454ea"/>`,
  },
  shield: {
    tilt: 4,
    sil: SHIELD,
    art: ([m, s, , ink]) =>
      `<path d="${SHIELD}" fill="${m}"/>` +
      `<path d="M11.7 37h40.6C50 46 43 52 34.5 56a6 6 0 0 1-5 0C21 52 14 46 11.7 37Z" fill="${s}"/>${pill(17, 18)}` +
      `<path d="M23 32l6.5 6.5L42 26" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  phone: {
    tilt: 6,
    sil: PHONE,
    art: ([m, s, l]) =>
      `<path d="${PHONE}" fill="${BEZEL}"/><rect x="18.5" y="10" width="27" height="44" rx="4" fill="${m}"/>` +
      `<path d="M18.5 40h27v10a4 4 0 0 1-4 4h-19a4 4 0 0 1-4-4Z" fill="${s}"/>` +
      `<rect x="27" y="12.5" width="10" height="3" rx="1.5" fill="${BEZEL}"/>` +
      `<rect x="23" y="21" width="18" height="6" rx="3" fill="#fff"/><rect x="23" y="30" width="12" height="6" rx="3" fill="${l}"/>`,
  },
  film: {
    tilt: -4,
    sil: FILM,
    art: ([m, s, l]) =>
      `<path d="${FILM}" fill="${m}"/><path d="M7 43h50v3a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6Z" fill="${s}"/>` +
      [13, 24, 35, 46].map((x) => `<path d="M${x} 17.5h6 M${x} 47h6" stroke="${l}" stroke-width="4"/>`).join("") +
      `<path d="M27 25.5a2 2 0 0 1 3-1.7l11 6.5a2 2 0 0 1 0 3.4l-11 6.5a2 2 0 0 1-3-1.7Z" fill="#fff"/>`,
  },
  flask: {
    tilt: -6,
    sil: FLASK,
    art: ([m, s, l]) =>
      `<path d="${FLASK}" fill="${l}"/><path d="M17.5 35h29L53 46a7 7 0 0 1-6 10.5H17A7 7 0 0 1 11 46Z" fill="${m}"/>` +
      `<path d="M11 48h42a7 7 0 0 1-6 8.5H17A7 7 0 0 1 11 48Z" fill="${s}"/>` +
      `<rect x="21" y="7" width="22" height="6" rx="3" fill="${s}"/>` +
      `<circle cx="27" cy="42" r="3" fill="#fff"/><circle cx="37" cy="46" r="2.2" fill="#fff"/>`,
  },
  book: {
    tilt: 5,
    sil: BOOK,
    art: ([m, s, l, ink]) =>
      `<path d="${BOOK}" fill="${m}"/><path d="M17 8h2v41h-9V15a7 7 0 0 1 7-7Z" fill="${s}"/>` +
      `<path d="M16 46h37v5a5 5 0 0 1-5 5H16a5 5 0 0 1 0-10Z" fill="${l}"/>` +
      `<path d="M17 50.5h36" stroke="${s}" stroke-width="2"/>${line("M27 20h17 M27 28h11", ink)}`,
  },
  wrench: {
    tilt: 0,
    sil: WRENCH,
    art: ([m, s, l]) =>
      `<path d="${WRENCH}" fill="${m}"/><path d="M33 40l-15 15a6.4 6.4 0 0 1-9-9l3-3Z" fill="${s}"/>` +
      `<circle cx="14.5" cy="49.5" r="2.6" fill="${l}"/>${shine("M31 15.5a10.5 10.5 0 0 1 5-4")}`,
  },
  gauge: {
    tilt: -3,
    sil: GAUGE,
    art: ([m, s, l, ink]) =>
      `<path d="${GAUGE}" fill="${m}"/><path d="M8 44h48a24 24 0 0 1-3 6 5 5 0 0 1-4 2H15a5 5 0 0 1-4-2 24 24 0 0 1-3-6Z" fill="${s}"/>` +
      `<path d="M16 36a16 16 0 0 1 32 0" fill="none" stroke="${l}" stroke-width="4" stroke-linecap="round"/>` +
      `<path d="M32 38l8-11" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="38" r="4.5" fill="${ink}"/>`,
  },
  gamepad: {
    tilt: -5,
    sil: GAMEPAD,
    art: ([m, s, l, ink]) =>
      `<path d="${GAMEPAD}" fill="${m}"/>` +
      `<path d="M4 38h56l.6 3a8 8 0 0 1-14 7L42 43H22l-4.6 5a8 8 0 0 1-14-7Z" fill="${s}"/>` +
      `<path d="M21 24v11 M15.5 29.5h11" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>` +
      `<circle cx="40" cy="32.5" r="3.2" fill="${l}"/><circle cx="46.5" cy="26.5" r="3.2" fill="${ink}"/>`,
  },
  chart: {
    tilt: 4,
    sil: CHIP,
    art: ([m, s, l, ink]) =>
      `<path d="${CHIP}" fill="${m}"/><path d="M10 44h44v1a9 9 0 0 1-9 9H19a9 9 0 0 1-9-9Z" fill="${s}"/>` +
      `<path d="M21 34v6 M43 22v18" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>` +
      `<path d="M32 27v13" stroke="${l}" stroke-width="7" stroke-linecap="round"/>`,
  },
} satisfies Record<string, Drawing>

export type StickerKind = keyof typeof drawings

/** Something went wrong. Not one to choose: it is always red. */
export const alertDrawing = {
  tilt: -5,
  sil: DISC,
  art:
    `<path d="${DISC}" fill="#f0443e"/><path d="M11.8 45a24 24 0 0 0 40.4 0Z" fill="#d2322d"/>` +
    `<path d="M32 19.5v13" stroke="#fff" stroke-width="6.4" stroke-linecap="round"/><circle cx="32" cy="43.5" r="3.8" fill="#fff"/>`,
}

/** Each kind's default colour. */
export const defaultColor: Record<StickerKind, StickerColor> = {
  ...filesTo(({ color }): StickerColor => color),
  laptop: "blue",
  monitor: "teal",
  server: "purple",
  mini: "green",
  vm: "yellow",
  cpu: "orange",
  folder: "yellow",
  terminal: "black",
  cloud: "blue",
  globe: "teal",
  doc: "blue",
  table: "green",
  picture: "blue",
  camera: "purple",
  calendar: "orange",
  cards: "pink",
  tabs: "mauve",
  home: "steel",
  info: "steel",
  hourglass: "yellow",
  plug: "steel",
  key: "yellow",
  stop: "orange",
  workflow: "purple",
  git: "orange",
  gear: "slate",
  newChat: "sage",
  search: "lagoon",
  store: "steel",
  daylight: "yellow",
  bell: "clay",
  person: "sage",
  robot: "mauve",
  pointer: "slate",
  four: "blue",
  bug: "orange",
  rocket: "blue",
  palette: "yellow",
  shield: "green",
  phone: "teal",
  film: "purple",
  flask: "teal",
  book: "blue",
  wrench: "slate",
  gauge: "orange",
  gamepad: "purple",
  chart: "green",
}
