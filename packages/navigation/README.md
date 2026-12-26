# @veynode/navigation

General-purpose page navigation. One route table drives both the phone (one page at a time, edge swipe back, bottom sheets) and the wide screen (panes by slot, dialogs). The core does not depend on any framework; the React bindings are in `@veynode/navigation/react`. It contains no logic of the app, so other projects can use it as is.

```bash
bun run --cwd packages/navigation demo   # open the demo; drag the window width across 600px to see both layouts
bun test packages/navigation
```

## Usage

```tsx
import { createBrowserHistory } from "@tanstack/history";
import { createNavigator, defineRoutes, routerHistory } from "@veynode/navigation";
import { OverlayHost, SplitView, StackProvider, StackView, useMode } from "@veynode/navigation/react";

const routes = defineRoutes(
  {
    agents:  { path: "/agents", root: true, slot: "list", title: "Sessions", view: AgentsPage },
    session: { path: "/agents/s/:sessionId", slot: "main", title: (p) => p.sessionId, view: SessionPage },
    info:    { path: "/agents/s/:sessionId/info", slot: "aside", phone: "cover", view: InfoPage },
  },
  { overlays: { "new-session": { title: "New session", view: NewSession } } },
);

export const navigator = createNavigator(routes, { history: routerHistory(createBrowserHistory()) });

navigator.to("session", { sessionId: "42" });   // params are typed; a missing one is an error
navigator.href("info", { sessionId: "42" });     // "/agents/s/42/info"
navigator.openOverlay("new-session");            // ?sheet=new-session
navigator.openOverlay("rename", { param: "42" }); // ?sheet=rename:42; the view reads overlay.param
navigator.up();                                  // up one level
navigator.back();                                // browser back
navigator.backTo(url);                           // the same if url is the page before, otherwise replaces
navigator.reset(url);                            // begins anew there, with nothing to go back to, such as after signing out

function Shell() {
  return useMode() === "stack"
    ? <StackView />
    : <SplitView layout={(s) => <Grid list={s.list} main={s.main} aside={s.aside} />} />;
}

<StackProvider navigator={navigator} breakpoint={600}>
  <Shell />
  <OverlayHost />
</StackProvider>
```

`OverlayHost` draws a plain sheet or dialog. To use the dialog of your own design system, pass `render`: it gets `content`, `close`, `closing` and `onGone`. Draw it closed while `closing` is true and call `onGone` when it has left the screen; until then the host keeps it. A dialog that handles Escape itself also needs `closeOnEscape={false}`. The host gives the focus back.

Page components call `usePage()`: `entry` (name, params, title), `backTo` (where the back button should go in the current layout; `undefined` means do not show it) and `goBack()`. Use `<PageScroll>` for the scroll container (for a chat, `<PageScroll anchor="end">`: it opens at the last message and stays there when the keyboard rises or falls and when the screen rotates; whether to scroll down when a new message arrives is up to the app). Use `<Link to={navigator.href(...)}>` for links.

## Safe area

Content must be able to scroll to the screen edges and pass under the notch, the Dynamic Island and the home indicator, so **the page itself has no padding**. `StackView` / `SplitView` pass the device's safe area to each page as CSS variables:

| Variable | Meaning |
| --- | --- |
| `--stack-inset-top/right/bottom/left` | The distance this page must keep clear |
| `--stack-window` (optional, set by the app) | The height of the window, see [An app on an iPhone's home screen](#an-app-on-an-iphones-home-screen) |
| `--stack-safe-top/…` (optional, set by the app) | Overrides the device value, for example in a PWA with its own title bar or in Electron; if not set, `env(safe-area-inset-*)` is used |

Whatever touches a screen edge uses these variables to keep clear of it:

- Title bar: `position: sticky; top: 0`, `padding-top: var(--stack-inset-top)`, with a ground of its own or a fade, so content scrolls under it. Not blurred: a phone works that out anew for each picture while something moves under it.
- `PageScroll`: ends with a built-in spacer of height `--stack-inset-bottom`, so the last line can scroll above the home indicator. Turn it off with `bottomInset={false}`.
- Tab bar: give it to `StackView` with `tabBar={<Tabs />} tabBarHeight="44px"`. It belongs to the root page: on a push it moves away with the root page and is covered by the new page, on a return it slides back with it, and it does not remount when you switch tabs. Only root pages reserve the extra `tabBarHeight`. The keyboard covers the tab bar instead of pushing it up, and the root page reserves nothing for it while the keyboard is up. Style it with `position: absolute; bottom: 0` and keep its content clear with `--stack-inset-bottom`, so the background reaches the very bottom of the screen. Do not show and hide it yourself outside the stack based on `stack.length === 1`: it would suddenly disappear or appear on the first frame of the transition.
- Anything else that floats over the page: pass `safeArea={{ bottom: "44px" }}`. A string is added to the device value, and the page's spacer then includes it. `false` means this edge is not kept clear.
- Overlays: dialogs keep clear of all four edges. A bottom sheet touches the bottom of the screen and its content adds padding for the home indicator, so the background reaches the very bottom.
- Wide-screen panes: `SplitView` provides the same variables, and `className` / `style` are applied to its outer frame. Fill the layout inside with `height: 100%` and do not use `100vh` / `100dvh`, or that layer will not get shorter when the keyboard rises (the library then falls back to panning the window: the input stays visible, but the title bar is pushed away). A phone in landscape is wide enough for panes, with the notch on the left or right; the outermost columns add their own padding with the variables (see demo.css).

The page's `viewport` must include `viewport-fit=cover`, or the browser reports a safe area of 0.

In a normal Safari tab the browser's own toolbar is at the bottom and `env(safe-area-inset-bottom)` is 0. To test the home indicator, use a PWA installed to the home screen, or set `--stack-safe-bottom: 34px` in the page to simulate it.

### Filling the screen in a Safari tab

Since iOS 26 the status bar and the address bar float over the page, but Safari still lays the page out only between them, and `env()` also reports 0. By default this leaves a blank strip at the top and bottom that page scrolling and transitions cannot reach. `StackView` extends into them by itself (turn it off with `edgeToEdge={false}`):

- How it works: Safari paints the part of the document that is scrolled out of the window under the two bars. So the document is made taller at the top and bottom (padding on `<body>`), a script holds the window in the middle and fingers cannot scroll it, and the page layer extends by the same amount at the top and bottom. The size and position of the app's own layout do not change.
- The extended distance is already included in `--stack-inset-top` / `--stack-inset-bottom`, so pages need no changes. A page that is in no stack, such as an error in place of the app, goes in `LonePage`, which does the same and needs no provider. For anything else there are `--stack-bleed-top` / `--stack-bleed-bottom` and `useBleed()`. They run a little past the screen; `--stack-edge-top` / `--stack-edge-bottom` say how far its edges are from the window, for what has to end there, such as a picture. They go by measured phones and are 0 where the bars are not the usual ones.
- The person can hide the toolbar (in the menu of Safari's address bar): a small address is left and the window is taller. `--stack-inset-bottom` is less by as much (`--stack-bars-away`), so what rests at the foot of a page glides down with it.
- Safari clips `position: fixed` to the area between the two bars, so it cannot extend. `OverlayHost` is the exception: `fixed` inside it is relative to the whole screen, so the backdrop and sheets can fill it. The same goes for a custom `render`; just keep clear with `--stack-inset-*`.
- It is only on when all of these are true: a Safari tab on iOS 26 or later, the view exactly fills the window, and the document itself does not scroll. PWAs, older systems and other browsers are unchanged. `SplitView` (including a phone in landscape) does not do this yet.
- Pages can no longer rely on `window.scrollY` being 0. The address bar also does not shrink on scroll, because what scrolls is an area inside the page (same as before).

### An app on an iPhone's home screen

With `apple-mobile-web-app-status-bar-style` set to `black-translucent` the page is drawn under the status bar, and `env()` reports the real insets. But iOS makes the window shorter than the screen by the height of the status bar, and a strip at the foot stays empty (iOS 27.3: 812 of 874). Once the document is as high as the screen, iOS makes the window as high too, with everything `fixed` in it; `100svh` and `clientHeight` keep the smaller value.

So the app gives its views and its document one height, `--stack-window`, which `LonePage` uses as well (without it, `100svh`):

```css
:root {
  --stack-window: 100svh;
}
@media (display-mode: standalone) {
  @supports (-webkit-touch-callout: none) {
    :root {
      --stack-window: min(100lvh, 100svh + env(safe-area-inset-top, 0px));
      min-height: var(--stack-window);
      overscroll-behavior-y: none;
    }
  }
}
```

The last line keeps the document in its place. There it gives way to a finger on anything that does not scroll, and takes the title bar off the screen; in a Safari tab `StackView` sees to that.

iOS keeps the style from the moment the page was put on the home screen: for a new one it has to be put there again. With `default` the page starts below the status bar, and the inset at the top, and so what is added here, is 0.

## Keyboard

Handled by [`@veynode/keyboard`](../keyboard/README.md), which `StackProvider` installs by default (turn it off with `keyboard={false}`, or pass `KeyboardOptions`; keep the object outside the component, do not create a new one on every render).

- `StackView` / `SplitView` end above the keyboard by themselves. Pages need no layout for the keyboard; just make sure the font size of inputs is at least 16px.
- Sheets and dialogs in `OverlayHost` are lifted above the keyboard as a whole. When the keyboard rises for an overlay, the page behind does not move, and it does not jump when the overlay closes.
- On a pop, when an overlay closes, or when a page becomes `inert`, inputs in the hidden page lose focus. On return, focus is not restored to an input, so the keyboard does not pop up again.
- The edge swipe back never starts inside an input, so selecting text or dragging the cursor handle there does not trigger it. Browser tabs on iOS have their own swipe back, so by default it is left to the browser there; otherwise both would move the page at once. When there is no previous page to go back to (a deep link opened directly in a new tab), and when installed to the home screen, `StackView` does it. `swipeBack` can force it on or off.
- When `PageScroll` is at the bottom, it stays at the bottom as the keyboard rises and falls. For a chat, use `anchor="end"`.

Before writing inputs and overlays, read the [keyboard rules](../keyboard/RULES.md). The manual regression checklist is in [TESTING.md](../keyboard/TESTING.md) and is shared by both packages.

## Rules

What a page, an overlay or a menu has to do is in [RULES.md](RULES.md). This is how the stack decides:

| Concept | How it is decided |
| --- | --- |
| Parent and child | Decided by the path prefix; there is no `parent` field |
| Stack | Computed from the URL every time, not stored separately |
| push / pop | Compares the stacks before and after: deeper is a push, shallower is a pop, same depth with a different top is a replace, a different root is a replace |
| Slot | Each `slot` shows the deepest page in the stack that fills it |
| Back button | Phone: the page below in the stack. Wide screen: shown only when the parent page is in the same slot as this page (and so is covered) |
| Up one level, `up` | Goes back in the browser when the previous history entry is the parent page; otherwise replaces with the parent page (deep links) |
| Overlay | A search param; several can be stacked, each with one history entry; Esc and back close only the top one. One with pages of its own is `paged` in the table: its `param` is the page, and `openOverlay(id, { param, replace: true })` turns to another while it stays open. One that covers the screen by itself, such as a picture, is `bare`: it gets no frame, but `closing` and `onGone` |
| Redirect | `redirect(resolved)` returns a new URL; it runs on first load, navigation and browser back, and throws after more than 8 redirects |
| Not found | `state.notFound` is true, and `stack` holds the prefix that did match |

## What this design avoids

| Problem | How it is avoided here |
| --- | --- |
| Several navigation systems on top of each other, such as file routes, a page stack written by hand and hosts for layers | One navigator only, and its state is a pure function of the URL. Nothing can get out of sync with the URL |
| Several overlapping tables of pages, with parents written again elsewhere | One table. Parents are derived from the path prefix, so an inconsistency cannot be written |
| Phone and desktop paths built separately, then merged | One stack, two views. Resizing the window does not lose pages or change their order |
| Arbitrary stacking: any page on top of any other, and back has to find its way to the first | The stack only follows the hierarchy; a link across pages goes to the target's standard place |
| push/pop is judged by how it is called, with every `navigate(` passing its own direction | Direction only compares the stacks before and after. Browser back and forward, deep links and navigation from code give the same result |
| Swipe back flickers | The leaving page and the new state are in the same render, and the page is removed only when the animation ends; a back gesture has already moved the page, so the second animation is turned off for that navigation |
| Scroll position and typed input are lost after going back | On the phone, pages in the stack all stay mounted; on a wide screen, when the page in a slot changes, `PageScroll` remembers the position per page |
| Focus return and where Esc lands are written separately in several modules | A push records the focus and a pop gives it back; Esc only closes overlays and never touches the page stack |
| Components everywhere build paths with `useRouter` / `useLocation` | Components only use `navigator.href(name, params)` and `usePage()`; paths appear only in the route table |
| The notch and home indicator are handled differently in each place, so content is covered or cut off | Pages have no padding and content scrolls to the edges; there is one set of `--stack-inset-*` variables, and parts that touch an edge keep clear by themselves |
| Whether a dialog is open is the component's own state: lost on refresh, and back cannot close it | An overlay is in the URL: it survives a refresh, and back can close it |

## What it does not do

- Data loading, code splitting, nested layout components: left to the app. A route's `view` can be anything, including a `lazy()` component.
- Keep component state across the width breakpoint (rotating a phone, resizing the window): the two layouts are two trees, so pages remount. Scroll position is restored; state such as an unsent draft belongs in a store keyed by id.
- Keep pages mounted across tabs: after a tab switch, the pages of the previous tab unmount. State to keep belongs in a store keyed by id.
- Drag to close a sheet: a sheet closes with the backdrop, a button, Esc or back.
- A history of its own: `routerHistory()` takes one of `@tanstack/history`, also that of a TanStack Router. Its second argument is what comes before the app's addresses on the host, such as `/app`. Such a router scrolls the window to its start with every page and dialog; turn that off after it is made, with `router.update({ ...router.options, scrollRestoration: () => false })`: the stack keeps the places itself, and under Safari's bars the window does not rest at its start. `createBrowserHistory()` needs a browser; on a server and in tests, `createMemoryHistory({ initialEntries: [url] })`.

## Why it is a package

Code used by only one app should live in that app. This is an exception because it is meant to be reused by other projects. It depends only on `@veynode/keyboard` and `@tanstack/history`, and internal packages should not depend on its business logic either.
