# @veynode/virtual-list

A list of any length that keeps only the rows near the screen in the page. It takes the place of `items.map(...)`: same place in the page, same content before and after it. It holds the reader's place when rows above change, and stays at the end of a chat. React; no logic of the app, so other projects can use it as is.

```bash
bun run --cwd packages/virtual-list demo   # a chat and, with ?lines, a plain list; "Check" tests the list in this browser
bun test packages/virtual-list
```

## Usage

Put it in anything that scrolls. There is nothing else to set up.

```tsx
import { VirtualList } from "@veynode/virtual-list";

// A list
<PageScroll>
  <Title />
  <VirtualList items={sessions}>{(session) => <SessionRow session={session} />}</VirtualList>
</PageScroll>

// Rows of one height
<VirtualList items={files} height={44}>{(file) => <FileRow file={file} />}</VirtualList>

// A chat: opens at its last row and stays there while the reader is there
<PageScroll anchor="end">
  <VirtualList items={messages} anchor="end" onNearStart={loadOlder}>
    {(message) => <Message message={message} />}
  </VirtualList>
</PageScroll>
```

| Prop | |
| --- | --- |
| `items`, `children` | The items, and what draws one |
| `keyOf` | What tells a row from the others. Only needed if the items have no `id` |
| `height` | A number, or `(item, width, by) => px`, with `undefined` for a row that has to be drawn to know |
| `samples` | Rows that the list draws once, out of sight, to read heights from. What they say is `by` in `height` |
| `estimate` | What a row of unknown height counts for until it is drawn. Default 80 |
| `gap` | Space between rows, in px |
| `anchor` | `"end"` for a chat |
| `onNearStart` | Time to load older rows: the first one is less than three views away, or twenty for a reader who has left the end. Called again when the first row is another one, and when it is close. It gets `around`, and whether it is less than three |
| `onNearEnd` | The same for the end, when the last row is drawn. It gets `around`: a function that says which rows are to stay for the reader, for a list that lets go of others as it loads |
| `hasLater` | There are rows after the last one that are not here: nobody counts as at the end there, and nobody is taken along with it |
| `onAtEndChange` | For a button that goes to the end: `onAtEndChange={setAtEnd}` |
| `onFollow` | What came or grew at the end has just moved what the reader sees, by this many px. Called before it is painted, to draw the jump as a glide |
| `defaultPosition` | Where it opens, as `onPositionChange` gave it. Read only when it opens. Without it, or when its row is gone, it opens as usual |
| `onPositionChange` | The reader has come to rest somewhere else, or the list goes: `{ key, top }`, the row at the top of the screen and how far from there it is. `undefined` where it would open by itself: at the start, or at the end of a chat |
| `choice` | One row can be chosen with the keys while the focus is in a field over the list: `{ listId, label, chosen, optionId }`. The list is then a listbox for a screen reader and its rows are options; how the chosen one looks is up to `children`, by a field of its item. `scrollTo` keeps clear of the `scroll-padding-top` of what scrolls then |
| `ref` | `scrollTo(key, { align, smooth })`, `scrollToEnd({ smooth, onJump })`, and `hold(element, up)`, which keeps an element of a row where it is on the screen while its row grows, also at the end of a chat |

State of a row that has to last, such as whether it is open, is kept outside and put into the items. They may be put together anew with every render: only rows with a field that changed are drawn and asked for their height again.

```tsx
const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

<VirtualList items={steps.map((step) => ({ id: step.id, step, open: open.has(step.id) }))}>
  {({ step, open }) => <Step step={step} open={open} onToggle={() => setOpen(toggled(open, step.id))} />}
</VirtualList>;
```

To open a list again where the reader left it, keep its position. It goes by the row, so it also holds when rows came or changed in the meantime:

```tsx
const places = new Map<string, VirtualListPosition | undefined>();

<VirtualList
  key={chat.id}
  items={chat.messages}
  anchor="end"
  defaultPosition={places.get(chat.id)}
  onPositionChange={(position) => places.set(chat.id, position)}
>
  {(message) => <Message message={message} />}
</VirtualList>;
```

Groups with headings are one list each, one below the other in the same scroll area. One that is far out of view draws no rows. To open at a certain row, such as one that was searched for, call `scrollTo` in an effect.

## Heights

Start without `height`. Every row is then measured when it is scrolled to, and the reader's place holds. With `height` the list knows how high all rows are soon after it opens: the scroll bar is right, a jump lands at once, and nothing is corrected later.

No number is written twice. A **sample** is a row, or a part of one, that the list draws once where nobody sees it, with your own component, in its own place and as wide as its rows. The heights of the others are worked out from what is read there:

```tsx
import { heightSample, VirtualList } from "@veynode/virtual-list";
import { markdownSample } from "@veynode/virtual-list/markdown";
import { textSample } from "@veynode/virtual-list/text";

const samples = {
  bubble: textSample((text) => <Bubble>{text}</Bubble>), // rows with one text
  answer: markdownSample({ draw: (text) => <Answer>{text}</Answer>, parse }), // rows of Markdown
  step: heightSample(<Step title="Sample" />), // rows of one height
};

<VirtualList
  items={messages}
  samples={samples}
  height={(m, _, by) => (m.card ? undefined : m.mine ? by.bubble(m.text) : by.answer(m.text))}
>
  {(m) => <Message message={m} />}
</VirtualList>;
```

- **`undefined`** is for a row that has to be drawn to know: a card, a formula. The list draws such rows out of sight, a few at a time, those next to the reader first, while nobody scrolls. So their heights are known ahead too, only a little later.
- `textSample` and `markdownSample` give `undefined` by themselves where a line's end is too close to tell, and for Markdown they do not know: HTML, footnotes, a block that the sample does not have in that place, such as a table in a list.
- `markdownSample` asks two things of the CSS. Code wraps (`white-space: pre-wrap`). In a table every column but the last is as wide as what is in it: its cells have one element inside, `width: max-content`, with a `max-width` if a column is not to push the others away. A cell with `whole` in the tree stays in one line, however wide (`white-space: nowrap; max-width: none`). The last one has the rest of the width, or its `min-width`, and its words wrap anywhere.
- `parse` gives the tree that is drawn, as remark makes it, with the same plugins.
- For a row of several parts write the sample yourself: `{ node, read: (drawn) => (item) => px }`, with `textIn(drawn)` for the texts in it, which show `WORDS`.
- In development the console says when a row is not as high as its `height`. The list then goes by what was drawn.
- `./text` brings Pretext, 43 KB gzipped, and `./markdown` 3 KB more. The list alone is 17 KB.

## What to know

- Rows leave the page when they leave the screen, and their state with them. See [RULES.md](RULES.md).
- Find in page, "select all" and the Tab key know only the rows that are drawn. A selection made by hand keeps up to 300 rows between its ends, to be copied whole; of a longer one only the ends and what is in view.
- While its width changes, as beside a panel that slides in, the rows in view follow, and the others when it has come to rest.
- A step up, however small, leaves the end. The list follows it again when the reader comes back down to it. The last bit of the way is the reader's own: the list goes there only when something comes, and not before a fling is over.
- A row takes whole px, so up to 1 px more than it is high. Browsers scroll by whole px: with 43.3 px what is in view would shift by the rest each time a row above it is measured.
- `scrollToEnd` ends a fling, of a finger and of a trackpad. A finger's takes two frames to stop, so how far the list went is told to `onJump`, to draw it as a glide; do not read it from `scrollTop` right after the call.
- It keeps its scroll position when `items` change. For other content, such as another chat, give it a `key`.
- `scrollTo` does nothing for a key that is not in the list.
- While it is hidden (`display: none`), on its own or with its scroll area, it does nothing at all, and catches up when it is shown.
- A row that is dragged past the one the reader is at is not followed: the view stays where it is.
- Browsers end an element at about 33 million px: 760,000 rows of 44 px. Rows beyond that cannot be reached.
- It does not do: a page that scrolls as a whole (it says so in an error), lists that scroll sideways, grids, columns that line up over all rows, and headings that stick.
- On the server, and so in a page built ahead, the list is empty.

## Testing

Scrolling needs a real layout, so it is tested in the browser: **Check** in the demo scrolls, changes, hides, leaves and opens a chat 400 times at random and looks at every painted frame for blank parts, gaps, a reader's row that moved, an end that was left, and an `onFollow` that said something else than what happened. Then it hides the list on its own. `?seed=2` walks another way, `?count=5000` is a longer chat. Run it in Chromium after a change to how the list scrolls or measures; in Safari and in the iOS simulator before a release and after an update of `@tanstack/virtual-core`.

## How it works

[TanStack Virtual](https://tanstack.com/virtual) lays out the rows, holds the reader's row and writes the scroll position; on iOS it keeps a correction back until a fling is over. Ours is around it: heights before drawing (samples, [Pretext](https://github.com/chenglou/pretext) for where lines end, and rows drawn ahead), staying at the end, finding the scroll area and what is around the list, and drawing 800 px ahead. TanStack is not visible outside, so it can be replaced.
