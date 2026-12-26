# Changelog

## Unreleased

- `navigator.reset(url)`: begins anew at an address, with no page before it to go back to.
- `routerHistory(history, base)`: for an app that is not at the root of its host.
- A page takes a pinch on what does not scroll too, such as its title bar. Zoomed in there, it could not be zoomed out again.
- `createBrowserHistory` and `createMemoryHistory` are gone: use those of `@tanstack/history` through `routerHistory()`. `history` is required in `createNavigator`.
- Renamed from `@veynode/stack`. The soft keyboard is its own package now, `@veynode/keyboard`; its functions and `useKeyboard` are no longer exported here.
- The edge swipe is left to the browser in a tab on iOS, which has its own: both moved the page. `swipeBack` still turns it on or off.
- The edge swipe also works over what scrolls inside a page; the browser took the finger for a scroll there. It leaves alone what has `touch-action: none`.
- `StackView` runs its pages under the status bar and the address bar of a Safari tab (iOS 26 and later), as they scroll and as they move. The insets grow by as much; `edgeToEdge={false}` turns it off. Overlays cover the whole screen with it. `useBleed`, `--stack-bleed-top`, `--stack-bleed-bottom`, `--stack-edge-top`, `--stack-edge-bottom`.
- With Safari's toolbar hidden, `--stack-inset-bottom` is smaller by what the bar gave back: a bar at the foot of a page rested as high as before, over an empty strip.
- `--stack-window`: the height of the window, for an app on an iPhone's home screen that is drawn under the status bar. `LonePage` takes it.
- `LonePage`: a page that is in no stack, such as an error in place of the app, runs to the edges of the screen as well.
- `<StackView tabBar tabBarHeight>`: a tab bar that moves with the root page, instead of vanishing as a page is pushed and popping up as it goes. It stays under the keyboard, also on Android, where the browser shrinks the page, and the root page then keeps no room for it.
- `<PageScroll anchor="end">` for a chat; `className` and `style` on `SplitView`.
- Navigation: moves made while a browser Back is pending wait for it. Overlays make the page behind inert, slide away when closed and give the focus back, the upper of two to the lower one.
- Pages set off more gently as they slide: they were a third of the way in the first frame.
- `<Link prepare>`: the page is built out of sight while the link is still pressed, and only has to slide in on the click. `navigator.pageAt(url)`.
- An overlay can have pages: `paged` in its config keeps it open as its `param` changes, and `openOverlay(id, { replace: true })` puts it in place of the top one.
- An overlay that covers the screen by itself, such as a picture, is `bare` in its config: it gets no frame, and every overlay's view gets `closing` and `onGone`.
- `<OverlayHost render>`: the frame gets `closing` and `onGone`. A closed overlay now stays until its frame calls `onGone`, so that it can move away; a frame that never calls it stays mounted.
