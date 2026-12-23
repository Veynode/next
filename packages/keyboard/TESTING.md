# Keyboard: manual regression checklist

The automated tests (`bun test packages/keyboard packages/navigation`) cover the logic and how the controller reacts to a simulated browser. They do not cover the timing of real iOS/Android browsers or the keyboard animation. A change to `packages/keyboard` needs the items it can affect; the whole checklist, in the environments below, is for the person, before a release. Demo: `bun --port 5180 packages/navigation/demo/index.html`; whole-page scrolling: `bun --port 5183 packages/keyboard/demo/document.html`. After a code change, Safari only really reloads when you change a query parameter (`?r=2`).

## Environments

| Environment | Status |
| --- | --- |
| iOS Simulator, iOS 27.3, iPhone 18 Pro, Safari tab, portrait | Since the browser draws the move: 1, 2, 5 (tap, drag down), 12 (emoji), 22. The others before that; **to be repeated** |
| The same in landscape | Tested before the browser drew the move; **to be repeated** |
| The same on an iPhone 17, in `apps/web` and not the demo | Portrait: 1, 3, 4, 5 (tap, drag down), 6, 7, 16 also at 75% and 125%, a hardware keyboard and back, a field in an `<iframe>`, 12 s and 3 min in the background with the keyboard up. Landscape: 1, 4, the line of the caret |
| The same as an app on the home screen, drawn under the status bar | 1, 3, 6 (back), 9 only as far as iOS lets it: once such an app was turned on its side and back, iOS gives its pages the height of the bar over the keyboard (68 px) as that of the whole keyboard, until the app is started anew. A page with nothing of ours gets the same, with either style of the status bar |
| iOS Simulator, iOS 27.3, iPad Pro 11, Safari tab, portrait and landscape; hide key, floating keyboard, hardware keyboard | Tested before the browser drew the move; **to be repeated** |
| Real iPhone, Safari tab | Not needed for a change: the simulator is what we test iOS on |
| Real iPhone, PWA on the home screen | **Not tested** |
| Real iPad: hardware keyboard, floating keyboard, split keyboard, Stage Manager, Slide Over | **Not tested** |
| Real Pixel 6, Android 17, Chrome 158, Gboard, tab, portrait | Tested: 1, 3, 4, 10, 12, 19, the tap of 5; 9 only for what is left over |
| Android PWA, Android Firefox, Samsung Internet, other keyboards | **Not tested** |
| Desktop Chrome / Safari / Firefox: focus a field, resize the window; nothing should change | Covered by logic tests, not tested on a page |

On Android: `adb reverse tcp:5180 tcp:5180`, then open `http://localhost:5180` on the phone. The page changes size in one step there, and a drag does not put the keyboard away (5, 15): that is the system's way.

## Checklist

Go through each item in portrait and in landscape. Write "✓" for a pass; if something is wrong, write what you see.

1. **Chat composer** (`#/agents/s/1`): tap the composer; it rises with the keyboard and does not overshoot and fall back; the last message is above the composer. Tap an empty area; both go back to where they were.
2. **List at its end**: scroll the list to the end, then tap the composer; the last message is still right above it; after the keyboard goes away the position is unchanged. With the list stopped in the middle, tap the composer; the list position does not change.
3. **Sheet** (`#/agents` → New): tap a field in the sheet; the sheet rises with the keyboard, the page is not zoomed, and the tap does not hit the backdrop and close the sheet.
4. **Long form** (`#/settings/form`): tap a field in the lower half of the screen; it is scrolled above the keyboard; the next field is visible; moving to the next field does not put the keyboard away. Scroll to the end first, then tap a field near the top that is still visible: the page does not move and the field stays visible. Tap the last one: it rises with the top edge of the keyboard. Use ∧ above the keyboard to go back to a field that has scrolled out: it stops below the title bar, not behind it. When a multi-line field is taller than the visible area, tap its last line and type: the line with the caret is always visible.
5. **Putting it away**: a tap on an empty area puts it away; a downward drag puts it away; a sideways drag does not; a tap on a button does not. A drag down from the composer, on its field too, puts it away; with several lines typed, dragging the caret down does not.
6. **Changing pages**: go back, close a sheet or switch tabs while the keyboard is up; the keyboard goes down and does not come up again after going back; no field is focused in a covered page.
7. **Edge swipe back**: selecting text in a field or dragging the caret handle does not trigger going back. In a Safari tab, when you drag from the edge, only one layer moves, and the animation does not play again after you let go.
8. **Whole-page scrolling** (the document page): focus a field in the lower half; the browser's own pan is kept and the page is not pushed back to the top.
9. **Rotation**: rotate while the keyboard is up; no lift or blank space is left over; another tap on the field raises it again. Rotate a chat that rests at the last message; it still rests at the last message, and the title bar's content is still there.
10. **Keyboard put away by the system** (the iPad's hide key, the Android back button): the page comes down and the focus stays; another tap on the field raises it again, and the title bar does not move.
11. **Hardware and floating keyboards** (iPad): the page makes no room for a floating keyboard; pinch the keyboard to float it, then spread it to dock it again; the focus is not lost and you can keep typing. With a hardware keyboard connected, the page only makes room for the small bar at the bottom.
12. **Switching keyboard types**: `tel`, `email`, `url`, number keyboard, emoji keyboard; the page follows when the height changes.
13. **A layout that makes no room**: set some layer in the page to `height: 100vh` and tap the lowest field; the window pans until the field is just visible, and returns to its original position when the keyboard goes away.
14. **The page behind a sheet**: with the keyboard up in a sheet, close the sheet directly; the page behind does not jump.
15. **Dragging a list to put the keyboard away**: drag down a chat that rests at its end; the keyboard goes away, and the list follows the finger smoothly without jumping back.
16. **Automatic zoom**: focusing any field does not zoom the page, nor with the page at 75% in Safari's menu (Page Zoom); it makes room for the keyboard there as well, and at 125%.
17. **Reduce motion** (system setting): the page goes straight to its place, with no tween.

18. **Edge to edge** (Safari tab, iOS 26 and later): lists scroll under the status bar and the address bar; push, back, edge drag, sheets and backdrops all run from the very top of the screen to the very bottom. Dragging the title bar or tapping the status bar does not move the window. The debug bar in the top right corner (`position: fixed`) does not jump when a field is focused. Rotate to landscape right after the keyboard goes away; the page does not stay shifted up.
19. **Tab bar**: on push it moves away with the list and is covered by the new page; on back and edge drag it slides back with the list, without suddenly disappearing or appearing; it does not flicker when you switch tabs. With a field on a root page, the keyboard covers the tab bar, which does not rise, and uncovers it in place.
20. **Moving the caret without typing**: in a long multi-line field, hold the space bar and drag the caret far down and back up, several times; within about a second after it stops, the caret is above the keyboard. Then scroll the page with a finger: it stays where you left it.
21. **Content that changes size**: with a field focused, let something above it grow (an error, an image); the field comes back above the keyboard.
22. **`Dialog`, `Sheet`, `Drawer` of `packages/ui`**: with a field inside, the whole overlay stays above the keyboard and its buttons can be reached; a tall one scrolls inside; the page behind does not move.

## What to look at

- The gap between the composer and the keyboard: about 100pt in a Safari tab (form accessory bar plus address pill); it should be smaller in a PWA.
- The first 0.4 seconds as the keyboard comes up: the composer should not move in the opposite direction.
- The first frames in either direction: the page sets off with the keyboard, without a jump, and never shows its end position for a frame.
- The last frame as the keyboard goes down: there should be no gap or overlap between the page and the keyboard.

## Simulator cheat sheet

Tools that type into the simulator press a key every few milliseconds. When a script changes a field while more keys wait, as a chat does that empties its field on Enter, iOS stops for about a second and drops those keys, on an empty page too. That is not a fault of the page: at the speed of a person nothing is lost. Type what comes after Enter in a call of its own.

```bash
xcrun simctl io <udid> recordVideo --codec h264 -f rec.mp4   # record the screen; stop with Ctrl-C or pkill -INT
ffmpeg -i rec.mp4 -vsync passthrough -vf "scale=180:-1,tile=14x3" -frames:v 1 sheet.png   # contact sheet, to go through frame by frame
# take one vertical strip per frame and put them side by side: the motion curves of keyboard and page; the easiest way to see what moves first and what jumps back
ffmpeg -i rec.mp4 -vf "select='gt(scene,0.0001)',crop=8:ih:iw*0.4:0,scale=8:1200,tile=150x1" -fps_mode vfr -frames:v 1 slit.png
```
