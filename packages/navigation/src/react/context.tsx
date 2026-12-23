import {
  type ComponentType,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { backTargetOf, type Mode } from "../layout";
import type { Entry, OverlayEntry } from "../match";
import type { Navigator, StackState } from "../navigator";
import { installKeyboard, type KeyboardOptions } from "@veynode/keyboard";
import { Ahead } from "./ahead";

/** What a route's `view` should be for the React views: a component that gets its entry. */
export type PageComponent = ComponentType<{ readonly entry: Entry }>;
export type OverlayComponent = ComponentType<{
  readonly overlay: OverlayEntry;
  readonly close: () => void;
  /** For one without a frame (`bare`): it is closed and on its way off the screen, and calls `onGone` when it has left. */
  readonly closing: boolean;
  readonly onGone: () => void;
}>;

interface StackContextValue {
  readonly navigator: Navigator;
  readonly mode: Mode;
  readonly ahead: Ahead;
}

const StackContext = createContext<StackContextValue | null>(null);
const PageContext = createContext<Entry | null>(null);

export interface StackProviderProps {
  readonly navigator: Navigator;
  /** Width in CSS pixels from which pages are laid out in regions. Default 600. */
  readonly breakpoint?: number | undefined;
  /** Force a mode instead of following the window width. */
  readonly mode?: Mode | undefined;
  /** Sets `document.title` from the top page. Pass `false` to leave the title alone. */
  readonly title?: false | ((state: StackState) => string) | undefined;
  /**
   * The soft keyboard: writes `--stack-keyboard` and friends on `<html>` (see `installKeyboard`).
   * Pass `false` to leave the keyboard to the app, or options to tune it.
   */
  readonly keyboard?: false | KeyboardOptions | undefined;
  readonly children: ReactNode;
}

export function StackProvider(props: StackProviderProps): ReactNode {
  const media = useMediaMode(props.breakpoint ?? 600);
  const mode = props.mode ?? media;
  const [ahead] = useState(() => new Ahead());
  const value = useMemo(() => ({ navigator: props.navigator, mode, ahead }), [props.navigator, mode, ahead]);
  const state = useSyncExternalStore(props.navigator.subscribe, props.navigator.getState, props.navigator.getState);
  const keyboard = props.keyboard;
  useEffect(() => (keyboard === false ? undefined : installKeyboard(keyboard)), [keyboard]);
  const titleOf = props.title;
  useEffect(() => {
    if (titleOf === false || typeof document === "undefined") return;
    const title = titleOf ? titleOf(state) : (state.overlays.at(-1)?.config.title ?? state.stack.at(-1)?.title);
    if (title !== undefined) document.title = title;
  }, [state, titleOf]);
  return <StackContext.Provider value={value}>{props.children}</StackContext.Provider>;
}

function useMediaMode(breakpoint: number): Mode {
  const query = `(min-width: ${breakpoint}px)`;
  const subscribe = useMemo(
    () => (listener: () => void) => {
      if (typeof window === "undefined") return () => {};
      const list = window.matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    [query],
  );
  const get = (): Mode => (typeof window !== "undefined" && window.matchMedia(query).matches ? "split" : "stack");
  return useSyncExternalStore(subscribe, get, () => "split");
}

function useStackContext(): StackContextValue {
  const value = useContext(StackContext);
  if (!value) throw new Error("@veynode/navigation: wrap the app in <StackProvider>");
  return value;
}

export function useNavigator<N extends Navigator = Navigator>(): N {
  return useStackContext().navigator as N;
}

/** The navigator's state; re-renders on every move. */
export function useStackState(): StackState {
  const { navigator } = useStackContext();
  return useSyncExternalStore(navigator.subscribe, navigator.getState, navigator.getState);
}

export function useMode(): Mode {
  return useStackContext().mode;
}

/** Where a link that is pressed says which page to build: not where there is none to slide in. */
export function useAhead(): Ahead | undefined {
  const { ahead, mode } = useStackContext();
  return mode === "stack" ? ahead : undefined;
}

/** The page to build out of sight, if a link to one is pressed. */
export function usePreparedPage(): Entry | undefined {
  const { ahead } = useStackContext();
  return useSyncExternalStore(ahead.subscribe, ahead.get, ahead.get);
}

export function PageProvider(props: { readonly entry: Entry; readonly children: ReactNode }): ReactNode {
  return <PageContext.Provider value={props.entry}>{props.children}</PageContext.Provider>;
}

export interface PageInfo {
  readonly entry: Entry;
  /** Where this page's back button goes in the current mode; `undefined` means show none. */
  readonly backTo: Entry | undefined;
  /** Closes this page and everything above it. */
  readonly goBack: () => void;
  /** This page is the top of the stack (in split mode: it is on screen). */
  readonly active: boolean;
}

/** The page a component is rendered in. Use it for back buttons and titles; never read the URL. */
export function usePage(): PageInfo {
  const entry = useContext(PageContext);
  if (!entry) throw new Error("@veynode/navigation: usePage() is only available inside a page");
  const { navigator, mode } = useStackContext();
  const state = useStackState();
  const backTo = backTargetOf(state.stack, entry, mode);
  const inStack = state.stack[entry.depth]?.key === entry.key;
  const active = inStack && (mode === "split" || entry.depth === state.stack.length - 1);
  return { entry, backTo, active, goBack: () => navigator.up({ from: entry }) };
}

export function renderPage(entry: Entry): ReactNode {
  const View = entry.route.view as PageComponent | undefined;
  return View ? <View entry={entry} /> : null;
}
