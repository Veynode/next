# Soft keyboard

`@veynode/keyboard` makes a mobile web page behave around the on-screen keyboard the way a
native app does: the page ends above the keyboard, a composer at the foot of the page rides up with
it, a sheet stands on it, the focused field is scrolled into view, and the keyboard is put away by
a tap or a drag. It is plain DOM code with no dependencies and works without the page stack; the
React hook lives in `@veynode/keyboard/react`.

```ts
import { installKeyboard } from "@veynode/keyboard";

const uninstall = installKeyboard();   // writes CSS variables on <html>
```

```css
#root { height: calc(100dvh - var(--stack-keyboard, 0px)); }   /* the page shrinks with the keyboard; not needed around StackView / SplitView */
input, textarea, select { font-size: max(16px / var(--stack-page-zoom, 1), 1em); }   /* iOS zooms the page on smaller text */
```

That is all a layout needs. `KEYBOARD_CSS` exports these rules, and the `fit` option adds the first
one for a selector you name.

For one element instead of the whole page, `avoidKeyboard(el, (px) => …)` calls back with the part
of it the keyboard covers: once per move where the browser draws it (see "How it moves"), else each frame. That is what `StackView` and `SplitView` use. It is also the
faster way around a large page: `--stack-keyboard` is inherited, so each change of it restyles
everything below the root. Inside an element passed to `avoidKeyboard` with a callback the two
animated variables therefore change in a step or three, not per frame. Keep a `position: fixed` bar
outside it, or give the bar a transition.

## What it writes

| | |
| --- | --- |
| `--stack-keyboard` | px the page gives up at the bottom: set once per move where the browser draws it, else animated like the keyboard. Absent when it is down |
| `--stack-safe-bottom` | the home-indicator inset, going to 0 as the keyboard covers it (feeds `--stack-inset-bottom` when the page stack is used) |
| `--stack-page-zoom` | iOS: the zoom of the page in Safari's menu while that is below 100%, such as `0.750`. A field needs 16 px as it is seen |
| `html[data-stack-keyboard]` | present while the keyboard is up; `="bar"` when it is only the bar for a hardware keyboard, `="leaving"` on its way down where the page follows it frame by frame, else empty |
| `html[data-stack-tight]` | present as well while it leaves less than 200 px of the page |
| `html[data-stack-gliding]` | present while the browser draws the move (iOS): a bar at the foot slides over a page that is laid out further down, so one that floats over a list has to cover what is below it too |
| `[data-stack-behind]` | on a box of `avoidKeyboard` (a `StackView`) while the keyboard is there for a sheet over it, until it is gone: what a page hides for the keyboard should not go there |
| `getKeyboardState()` / `subscribeKeyboard(fn)` / `useKeyboard()` | `{ up, height, lift }`, notified when it goes up or down, not per frame |
| `fieldMiddle()` | px below the top of the window where iOS wants the middle of a field that takes focus; undefined elsewhere |
| `typingInFrame(frame, typing)` | A field in this iframe has got the focus, or lost it, as its page says |

## Behaviour

- **Composer / bottom bar**: put it last in a flex column that fills the shrinking root; no `position: fixed`.
- **Fixed elements** sit in the layout viewport, under the keyboard. Use `bottom: var(--stack-keyboard, 0px)` (`KEYBOARD_OFFSET`).
- **Focused field**: scrolled above the keyboard through every scroll area around it, and kept in view while typing, clear of sticky bars inside those areas (a title bar, a row of buttons). Mark a field's wrapper `data-field` to bring the label along (and where an animation moves the field: the wrapper, which stands still, is what is measured), and an area that is to stay where it is `data-stack-stay`. A field too tall to show whole shows the line the caret is on; a textarea with thousands of lines says where that is with `data-caret-after="<place> <px>"` (`src/caret.ts`), or all of its text is laid out with every key. A field in a sticky bar moves nothing: scrolling would not move it either.
- **Caret and layout changes**: the field is also brought back when the caret moves without typing (holding the space bar, a selection) or when something around it changes size. iOS sometimes scrolls on by itself after such a move; the caret is brought back once that stops. A scroll by hand, by VoiceOver or by the app is left alone until the next typing, caret move or focus.
- **Scroll areas at their end** (`data-stack-scroll`, which `PageScroll` sets) stay at their end as the page shrinks and grows: the last chat message stays above the composer. A form with the focused field in it does not: it only moves as far as the field needs, on the edge of the keyboard. With the value `end` (`<PageScroll anchor="end">`) also when everything fitted before. The area under a dragging finger follows the finger.
- **Putting it away**: a tap on empty page, or a downward drag, blurs the field. A tap on a button, a link or a field keeps it, and so does anything that starts inside `data-stack-keep-keyboard`. A drag may start on any of them, the focused field included, unless it is after the text: the field is scrolled down (or what scrolls its text, an editor with `data-stack-text`) or has a selection, the finger rested on it for half a second, or it started at a caret with text after it. A drawer that is itself dragged away (`data-stack-sheet`) keeps that drag, and the keyboard until it goes. Keep the keyboard on a send button with `pointerdown` → `preventDefault()`.
- **A layout that makes no room** (a fixed `100vh` inside, iOS only): the window is scrolled by exactly what the focused field lacks, with the keyboard. The field being typed in is always visible.
- **A page behind a sheet** (`inert`, or `aria-hidden="true"` as Base UI's dialogs set it) stays as it is while the keyboard is up for the sheet.
- **Keyboard put away by the system** while the field keeps focus (iPad's hide key, Android back): the page comes back down, the focus stays, and a tap on the field raises both again.
- **Pages that go `inert`** blur their focused field.
- **Hardware and floating keyboards** take nothing from the bottom, so the page keeps its height. Switching between docked and floating keeps focus and typing.
- **Shadow DOM** fields are recognised.
- **Fields in an `<iframe>`**: the page cannot see their focus, only that the frame has it. A keyboard that comes then makes the page shorter, by the frame, as nothing in there can be slid from outside. `fieldMiddle()` is for the frame's page to hold its field at, and `typingInFrame(frame, typing)` to tell what it says of its focus; without that the room goes some 0.4 s late.

## Options

| option | default | |
| --- | --- | --- |
| `root` | `<html>` | element that gets the variables |
| `scroll` | `"auto"` | `"contained"`: the page fits the window and scrolls inside (an app shell). `"document"`: the window itself scrolls (an article, a plain form): the page is not shrunk and the browser's own pan and scroll-into-view are left alone; only the variables are published. `"auto"` decides when a field is focused, from whether the document scrolls |
| `reveal` | `true` | scroll the focused field into view |
| `stickToEnd` | `true` | keep scroll areas at their end |
| `dismissOnTap` / `dismissOnDrag` | `true` | put the keyboard away on a tap / drag |
| `motion` | platform curves | `{ rise, fall }`: `{ duration, curve: [x1, y1, x2, y2], lead }`. `lead` is how many ms in the page starts, for the time the browser takes to report the keyboard (32 on iOS) |
| `fit` | – | selector that gets `height: calc(100dvh - var(--stack-keyboard))` |

Pass options as a stable object (hoist it out of the component) when using `<StackProvider keyboard={…}>`.

## How it measures

- **iOS** never resizes the layout viewport; it shrinks `visualViewport` and pans the page. The layout height is read from a `100dvh` probe (`innerHeight` follows the visual viewport down), compared with the height the page had at rest at this width, and the pan is undone with `scrollTo` (to 0, or to where the window rests when the page runs under Safari's bars) because the shrunken page already makes room. Do not rely on `window.scrollY` in a contained page.
- **The pan.** iOS decides at focus how far to pan, from where the field stands at that moment, and reports the keyboard ~140 ms later. During `focusin` the field is moved near the top of the screen and put back before anything is painted, so iOS finds nothing to pan. The keyboard's height is not guessed for this, with one exception: under Safari's bars (`edgeToEdge` of `StackView`) the window has room to scroll up as well, and iOS would bring the field to the middle of the visible part. There it is held in that middle, which takes the keyboard's height: a guess the first time, what was measured after that. The arrows over the keyboard (from field to field) are different: iOS looks for the field only 65 to 130 ms after the focus. There the field is held for 200 ms, hidden, and a still copy stands in its place until then (`src/stand-in.ts`). The page hears of no press for an arrow, so a focus that follows neither a finger nor a key is taken for one: 300 ms after a finger, Tab or Enter, 50 ms after any other key.
- **Android and every other browser** make the room themselves. The controller adds `interactive-widget=resizes-content` to the viewport tag, unless the page already has an `interactive-widget` of its own, and takes it back when uninstalled. The layout is then already smaller: the height is reported and nothing is lifted. A browser that ignores the tag gets the same treatment as iOS, without the undoing of the pan at focus. iOS is never asked: from 27.3 Safari reads the tag, but `resizes-content` resizes the layout and pans anyway, and with `overlays-content` the page is told nothing about the keyboard.
- A pinch zoom (the visual viewport is narrower than the layout) and a change under 24 px (a toolbar) are not keyboards. `visualViewport.scale` cannot tell: at a page zoom of 75% in Safari's menu it is 0.75 at rest.

## How it moves

On iOS the page is laid out once for the lower keyboard of the two (the old one going up, the new one going
down), what has another place then is found by measuring, and each such part slides by a `transform`
animation (`src/glide.ts`). No frame of it needs the main thread. Going up, the page makes its room when the
move ends. A part keeps its layer (`will-change: opacity`) while the keyboard is up, and the caret is hidden
on the way, as iOS draws it where the field is laid out.

It falls back to a tween with a layout every frame when the window has to scroll for the field, when a part
is already moved by an animation of the app's, and when a see-through bar would slide over rows that stay.

On a tap or drag that puts the keyboard away the page sets off first and the field loses the focus a frame
later, since Safari draws no frame for a while after that.

## Support

Verified by an automated suite that drives the controller against a simulated browser (fake
`visualViewport`, manual clock): iOS and Android paths, document mode,
tap/drag dismissal, scroll pinning. Verified by hand in the iOS Simulator (iOS 27.3, Safari tab,
portrait and landscape): iPhone 18 Pro and iPad Pro 11-inch, the latter also with the hide key, a
floating keyboard and a hardware keyboard.

Verified on a real Pixel 6 (Android 17, Chrome 158, Gboard, a tab): chat, long form, sheet, tab bar,
emoji keyboard, back button.

**Not verified:** a real iPhone or iPad, split iPad keyboards, Stage Manager and Slide Over, home-screen
web apps, Android Firefox, Samsung Internet.
See `TESTING.md` for the checklist to run on a device, and `RULES.md` for the rules a
page, a field or a sheet has to follow and how other libraries do it.

## Known differences from a native app

- No interactive dismissal: a native app lets the finger drag the keyboard down; a page cannot track the keyboard, so it goes away when the drag starts.
- Safari draws pages at 60 frames a second by default, also on a screen of 120, where the keyboard itself moves at 120. Only the person can change that (Safari's feature flag "Prefer Page Rendering Updates near 60fps").
- Safari draws a form-accessory bar (previous / next / done) and the address pill above the keyboard, about 100 pt; a page cannot remove them or see them in `visualViewport`, so a composer sits above that gap. Home-screen web apps have no address pill.
- While the keyboard is up iOS may scroll the window up under Safari's bars (seen on quick switches between fields with different keyboards). The page is put back at once, but `position: fixed` boxes stay up to 72 px too high until the keyboard is gone; nothing a script does brings them back. Pages and sheets are not affected.
- In landscape with Safari's tab bar showing, the keyboard and its bar can leave no visible page at all.
- As a field loses focus Safari draws no frame for 65 to 95 ms, on an empty page too (iOS 27.3 Simulator), while its keyboard already moves. A tap or drag on the page is not affected (see "How it moves"). With the ✓ above the keyboard the focus is gone before the page hears of it: the page starts late there and makes up for it in one larger step.
- On Android the page takes its new size in one step, about 60 ms after the field has the focus, and the keyboard slides in after it. A drag does not put the keyboard away; a tap on the page and the back button do. That is the system's own behaviour.
- On a phone in landscape in Safari, keyboard and accessory bar leave a few dozen points of page; hide your chrome with `html[data-stack-tight]`.

## API

`installKeyboard(options?) → uninstall`, `getKeyboardState()`, `typesOnScreen()` (a keyboard on the screen, not a hardware one), `subscribeKeyboard(listener)`,
`avoidKeyboard(el, apply?) → stop`, `isTextEntry(el)`, `KEYBOARD_CSS`, `KEYBOARD_OFFSET`, `KEEP_KEYBOARD_ATTRIBUTE`, `END_ANCHOR_ATTRIBUTE`, `INSET_SPACER_ATTRIBUTE`,
and the pure functions the controller is built from (`measureKeyboard`, `keyboardOverlap`, `nextRest`,
`revealDelta`, `restsAtEnd`, `dragDismisses`, `isTap`, `tween`, `cubicBezier`,
`takesKeyboard`, `insetUnderKeyboard`, motion constants), which need no DOM.
