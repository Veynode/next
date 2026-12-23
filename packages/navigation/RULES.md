# Page stack rules

Read this before you add a page, an overlay or a menu, or change this package. The API is in [README.md](README.md). Anything with a field in it also follows the [keyboard rules](../keyboard/RULES.md).

**Who does it**: `stack` = `@veynode/navigation` already does it, so the page must not do it again; `page` = up to whoever writes the page or component; `gap` = decided, but not done yet (collected in [section 3](#3-gaps-in-the-current-state)).

## 1. Principles

1. **The URL is the only navigation state.** The stack, the overlays and the direction of a move are computed from it. Nothing else remembers which page is open.
2. **A page has one place.** Its path says what it stands on, wherever the person came from.
3. **Back undoes the last thing opened**: first a menu, then an overlay, then the page.
4. **Leaving loses nothing.** A page can go at any time, so what matters is kept outside it.
5. **One stack, two layouts.** A phone and a wide screen show the same stack; neither has pages or rules of its own.
6. **A page fills the screen; the insets say what to keep clear.** The page does not look for the notch, the browser's bars or the keyboard itself.

## 2. Rules

### A. Routes and addresses

- **A1** One route table. A page is one row in it, and its parent follows from its path: there is no `parent` field, and no second table, stack or context that tracks pages. `page`
- **A2** What tells one page from another is in the path (`/s/42`). What only changes how it looks (a filter, a tab inside the page) is a search param. `page`
- **A3** Go somewhere by name: `navigator.to(name, params)`, or `<Link to={navigator.href(name, params)}>` for anything that can be a link, so that it also opens in a new tab. Do not put paths together by hand. `page`
- **A4** Do not read the URL in a component. `usePage()` has the page's own params; `window.location` belongs to the top page, and pages below it are mounted too. `page`
- **A5** `root: true` starts a stack of its own, for each tab for example. Nothing above it in the path is part of the stack. `page`
- **A6** `redirect` depends only on the address it is given. It runs on every move, Back included, and throws after 8 hops. `page`

### B. Moves

- **B1** The direction is judged from the two stacks: deeper is a push, shallower a pop, the same depth or another root a replace. A page never says which one it is. `stack`
- **B2** A link to a page elsewhere in the app goes to that page's own place. It is not put on top of the current one. `page`
- **B3** Use `replace` when going back to the current address would make no sense: after creating something, from the form to what was created. `page`
- **B4** Moves made while a browser Back is still on its way wait for it, and a double tap does not go back twice. Do not add timers or flags against it. `stack`
- **B5** Do not animate a page change yourself on top of the stack's. An animation of the app's own is for a `replace`, which the stack does not animate. `page`

### C. Going back

- **C1** The back button in a page is `goBack()` and shows only when `backTo` is there. On a wide screen the parent is often on screen already. `page`
- **C2** "Up" and "Back" differ. `up()` goes to the parent, also after a deep link, and does not make the history longer. `back()` follows the history. A button in the interface means up. `stack`
- **C3** Never ask "Leave without saving?". What was typed is kept by the id of what it belongs to and is there again on return: after going back, after switching tabs, and when the layout changes between phone and wide. In Veynode the composer does it with `useUnsent(id)` (`apps/web/src/data/unsent.ts`). `page`
- **C4** An action that must not be done by accident is confirmed where it is started, not on the way out. `page`
- **C5** With a menu or a picker open, Back closes it and the page stays. `gap`

### D. The life of a page

- **D1** On a phone every page in the stack stays mounted, out of sight and `inert`. On a wide screen only the top page of each region is mounted. `stack`
- **D2** A page unmounts when it is popped, when its tab is left, and when the layout changes between phone and wide. State that must outlive that is in a store keyed by id: chats, terminals, remote screens, unsent text. `page`
- **D3** A page that is mounted is not always seen. Whatever should run only while it is seen (a video, a poll, a shortcut) asks `usePage().active`. `page`
- **D4** Scroll inside `PageScroll`. It remembers its position per page; a chat uses `anchor="end"`. The document does not scroll. `page`
- **D5** A page that throws is replaced where it is, with a way to try again, and the pages around it go on. Wrap each page in its own error boundary through `renderPage`. `page`
- **D6** A page that takes a while to draw gets `prepare` on the links to it: on a phone it is built while the link is still pressed. It may go again without having been seen, so nothing may happen only because it is mounted: that waits for `usePage().active`. `page`

### E. Edges and layout

- **E1** A page has no padding for the safe area. What touches an edge (title bar, last row, floating bar) keeps clear with `--stack-inset-*`. Do not use `env(safe-area-inset-*)` in a page. They change with Safari's bars and the keyboard: a height you measure and hand on is without them, and the style adds them. `page`
- **E2** No `position: fixed` in a page: while pages move it is fixed to the page and not to the window, and Safari clips it at its bars. Use `sticky`, or `absolute` in the page. `page`
- **E3** Inside a view use `height: 100%`, not `100vh` or `100dvh`, or the keyboard gets no room. The view itself is `var(--stack-window)` high, not `100svh`: on an iPhone's home screen that is less than the screen. `page`
- **E4** Give the tab bar to `StackView` as `tabBar`. Do not show and hide it by the depth of the stack. `page`
- **E5** Do not rely on `window.scrollY` being 0: under Safari's bars the window rests further down. `page`
- **E6** Whether it is a phone or a wide screen is `useMode()`, in one place for the app, not a width of your own. `page`
- **E7** Every page reaches all edges of the screen, also what is not in the stack: an error in place of the app, an address no route has, a first frame before the app has started. No strip of another colour at the top or the foot, and no scroll area that ends above the foot: rows go on under the browser's bar, and the last one comes to rest clear of it. In the stack that is done; anything else that fills the window goes in `LonePage`. An MCP App gets the same number as `safeAreaInsets.bottom`. `page`

### F. Overlays

- **F1** A dialog or sheet the person can stay in is an overlay in the URL (`openOverlay`), not an `open` flag in a component. It then survives a reload, and Back closes it. `page`
- **F2** What it is about goes in `param`, as an id and not as content: the address ends up in the history and in copied links. `page`
- **F3** The view loads what it shows from that id. After a reload nobody has handed it anything. If the thing is gone it says so and can still be closed. `page`
- **F4** Close it with the `close` it is given: that closes this one only, and only while it is on top. `page`
- **F5** `openOverlay` twice opens two. Where one gesture may report twice (a long press on Android), check first that none is open. `page`
- **F6** To close an overlay and go somewhere, call both one after the other. They are done in order. `stack`
- **F7** A frame of your own (`render`) stays until it has called `onGone`, takes no taps while `closing`, and leaves Escape to one side only (`closeOnEscape={false}` if it handles it). The same goes for an overlay that is `bare`, which has no frame. `page`

### G. Menus and pickers

- **G1** A menu is not in the URL: nobody needs it back after a reload. `page`
- **G2** On a phone, a menu of actions for a thing in a list opens as an overlay, a drawer with rows a finger can hit. On a wide screen it is a menu. Both show the same actions. `page`
- **G3** Close a menu before going to another page. It is drawn outside the page, so on a push it could stay over the next one. `page`
- **G4** With the keyboard up, see I3 of the [keyboard rules](../keyboard/RULES.md). `page`
- **G5** On a phone, a choice opens as a drawer: a menu there covers what is beside its button, and has no room for what a choice says about itself. `Picker` of `packages/ui` is the drawer there and a menu on a wide screen. Only a `Select` in a row of settings, whose values are a word or two, is a menu there too. `page`

### H. Motion and gestures

- **H1** A new move takes over from the one still running. Do not block input until an animation has ended. `stack`
- **H2** With "Reduce motion" on, pages change at once. `stack`
- **H3** In a Safari tab on iOS the swipe from the edge is the browser's own, and the stack does not answer it with a second animation. Elsewhere on touch the stack does it. `stack`
- **H4** Something dragged sideways (a slider, a carousel) stays clear of the left 28 px. What needs every touch for itself, such as a remote screen, has `touch-action: none`: no swipe starts on it. `page`
- **H5** A `cover` page comes from below and has no edge swipe, so it needs a visible way to close it. `page`
- **H6** An `<iframe>` keeps the touches on it, so no swipe starts there. One that runs to the left edge gets a narrow empty element over that edge. `page`

### I. Focus and accessibility

- **I1** After a push the focus is in the new page; after going back it is on what opened it. A field does not get it back, or the keyboard would come up. `stack`
- **I2** Pages behind the top one, and all pages behind an overlay, take no focus and are not read out. `stack`
- **I3** Each page has a title in the route table, and each overlay a name for screen readers. `page`

### J. When something is not there

- **J1** An address no route has shows "not found" inside the app's frame, with a way back. `page`
- **J2** If the person deletes what they are looking at, go up from it first (`up({ from })`), then delete it. `page`
- **J3** If it was deleted elsewhere, the page stays, says so and keeps its back button. Do not move the person away on your own. `page`
- **J4** "Not there" and "not connected" are two messages. Say that something is gone only when the source has answered. `page`

## 3. Gaps in the current state

Checked against `apps/web` and `packages/*` on 2026-12-22.

| # | Rule | Current state | Effect |
| --- | --- | --- | --- |
| 1 | C3 | An answer being written on a question card, and the agent and folder chosen on the New page, are still kept in the component | They are lost on going back and when the layout changes |
| 2 | C5 | Menus and pickers have no part in the history | Back with a menu open leaves the page |
| 3 | A1, A3, E1, E2, E7 | Only written down here; for A4 and TanStack's own navigation the linter has rules in `apps/web` | Nothing in `bun run check` notices when they are broken |
| 4 | E7 | `SplitView` does not run under Safari's bars | None seen on a phone in landscape (iPhone 18 Pro, iOS 27.3): Safari has a toolbar of its own at the top there, and behind the view is the same paper |

## 4. Acceptance

After changing this package, run `bun run test packages/navigation` and name the moves below that the change can affect. Going through all of them, in the demo at a phone's width and at a wide one, is for the person, before a release:

| Move | Start | Interruption |
| --- | --- | --- |
| Push, pop, `cover`, tab switch, overlay, two overlays | From a link, a deep link, after a reload | Back during the animation, a double tap, a swipe let go halfway, a change of width, the keyboard up |

Look for four things: whether any frame shows the wrong page or none; whether the page behind is where it was left; where the focus is; whether Back leads where the person expects. The items for touch, safe area and tab bar are in the shared [TESTING.md](../keyboard/TESTING.md) (6, 7, 14, 18, 19).
