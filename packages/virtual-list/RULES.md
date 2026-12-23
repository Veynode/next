# Rules for long lists

For whoever writes a list or a row. The package does what it can by itself; these are the parts it cannot.

## Which list

1. **Use it when a list can get long**: messages, sessions, files, logs. A menu or a form of a few rows stays a `map`.
2. **Start with `items` and `children` only.** Add `height` when the scroll bar or far jumps matter, or when many rows are unknown above the reader.
3. **No list inside a row of another.** Several lists in one scroll area are fine, one below the other, with other content around them.

## Rows

4. **What a person opens, types or picks in a row is kept outside the row**, by the item's id: rows leave the page with their state. The row with the focus or a selection stays, but only while it has it.
5. **An item that changes is a new object, never the old one with another value in it.** Items are compared field by field, so putting them all together anew is fine, but a field that is itself a new object or function each time counts as a change: the row is drawn again.
6. **Keys belong to the item, never to its index.** Older rows move every index.
7. **Nothing in a row depends on the height of the window** (`vh`, `dvh`).
8. **Pictures have their size before they load.** Otherwise the row grows under the reader.
9. **A row animates only `transform` and `opacity`** when it comes in. It comes in again each time it is scrolled to, so an entrance is for new items only, and the app knows which those are.

## Heights

10. **`height` goes by the item, the width and the samples, and by nothing else.** What else it depends on, such as an open row, is a field of the item. Each item is asked once, and again when a field of it changed.
11. **Give `undefined` for a row that changes while it is seen**: the answer being written, a card, an open step.
12. **A row is also drawn out of sight.** One that gives `undefined` may be, before anybody sees it. It loads nothing from the network and starts nothing then; a row that does gives a number.
13. **Heights are read from samples, never copied from the CSS.** Samples are made outside the component, from the components that draw the rows. `read` reads all it needs at once: the sample is gone afterwards.
14. **Inline code and other padded text in a line has `line-height: 1` and `box-decoration-break: clone`.** Otherwise a line with it is a little higher than the others.
15. **Text wraps in the browser's default way**: no `text-wrap: balance` or `pretty`, no `hyphens: auto`, and a line height other than `normal`.
16. **A warning in the console about a height is a bug.** Fix the sample or the function; do not round it away.

## Scrolling

17. **Only the list writes the position of its scroll area.** Use `scrollTo` and `scrollToEnd`. `PageScroll` and the keyboard package may: they go to the same end.
18. **Do not scroll down when something arrives.** With `anchor="end"` the list does, if the reader is there. After the person sends something, call `scrollToEnd()`.
19. **No `scroll-behavior: smooth` and no `column-reverse`** on the scroll area.
