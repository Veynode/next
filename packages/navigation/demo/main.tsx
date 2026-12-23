/**
 * Demo: one route table, two layouts. Under 600px wide it is a phone (one page at a time,
 * edge swipe, sheets); from 600px it lays the same stack out in regions.
 */
import { type ReactNode, StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserHistory, parseHref } from "@tanstack/history";
import { createNavigator, defineRoutes, type Entry, routerHistory } from "../src/index";
import {
  inset,
  Link,
  OverlayHost,
  type OverlayComponent,
  PageScroll,
  SplitView,
  StackProvider,
  StackView,
  useMode,
  useNavigator,
  usePage,
  useStackState,
} from "../src/react/index";

const sessions = Array.from({ length: 30 }, (_, i) => ({
  id: String(i + 1),
  title: `Session ${i + 1}`,
  agent: ["Claude Code", "Codex", "Gemini CLI"][i % 3] ?? "",
}));
const sessionTitle = (id: string | undefined) => sessions.find((s) => s.id === id)?.title ?? `Session ${id}`;

// ---- pages ---------------------------------------------------------------------------------

function Bar(props: { readonly title: string | undefined; readonly children?: ReactNode }): ReactNode {
  const { backTo, goBack } = usePage();
  return (
    <header className="bar">
      {backTo && (
        <button type="button" onClick={goBack} aria-label={`Back to ${backTo.title ?? ""}`}>
          ‹ {backTo.title}
        </button>
      )}
      <h1>{props.title}</h1>
      {props.children}
    </header>
  );
}

function AgentsPage({ entry }: { readonly entry: Entry }): ReactNode {
  const nav = useNavigator<typeof navigator>();
  const state = useStackState();
  return (
    <PageScroll>
      <Bar title={entry.title}>
        <button type="button" onClick={() => nav.openOverlay("new-session")}>
          New
        </button>
      </Bar>
      <div className="list">
        {sessions.map((s) => {
          const href = nav.href("session", { sessionId: s.id });
          const current = state.stack.some((e) => e.path === href);
          return (
            <Link key={s.id} to={href} aria-current={current ? "page" : undefined}>
              {s.title}
              <small>{s.agent}</small>
            </Link>
          );
        })}
      </div>
    </PageScroll>
  );
}

function SessionPage({ entry }: { readonly entry: Entry }): ReactNode {
  const nav = useNavigator<typeof navigator>();
  const id = entry.params.sessionId ?? "";
  const [sent, setSent] = useState<string[]>([]);
  const field = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const send = (): void => {
    const text = field.current?.value.trim();
    if (!text) return;
    setSent((s) => [...s, text]);
    if (field.current) field.current.value = "";
    // Send keeps the keyboard up, as in Messages: the button never takes the focus.
    requestAnimationFrame(() => end.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
  };
  return (
    <>
      <PageScroll bottomInset={false} anchor="end">
        <Bar title={entry.title}>
          <Link className="btn" to={nav.href("sessionInfo", { sessionId: id })}>
            Details
          </Link>
        </Bar>
        <div className="content">
          {Array.from({ length: 40 }, (_, i) => (
            <div className="msg" key={i}>
              {sessionTitle(id)} · message {i + 1}. Scroll down, open another page and come back: the position is kept.
            </div>
          ))}
          {sent.map((text, i) => (
            <div className="msg mine" key={`s${i}`}>
              {text}
            </div>
          ))}
          <div ref={end} />
        </div>
      </PageScroll>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea ref={field} rows={1} placeholder="Message…" aria-label="Message" enterKeyHint="send" />
        <button type="submit" className="btn primary" onPointerDown={(e) => e.preventDefault()}>
          Send
        </button>
      </form>
    </>
  );
}

function SessionInfoPage({ entry }: { readonly entry: Entry }): ReactNode {
  const nav = useNavigator<typeof navigator>();
  const mode = useMode();
  const id = entry.params.sessionId ?? "";
  return (
    <PageScroll>
      <Bar title={entry.title}>
        {mode === "split" && (
          <button type="button" onClick={() => nav.up({ from: entry })} aria-label="Close details">
            ✕
          </button>
        )}
      </Bar>
      <div className="content">
        <div className="msg">
          Details of session {id}. They cover the page from the bottom on a phone, and sit in the right column on a wide
          screen.
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={() => nav.openOverlay("confirm")}>
            Delete session…
          </button>
        </div>
      </div>
    </PageScroll>
  );
}

function SettingsPage({ entry }: { readonly entry: Entry }): ReactNode {
  const nav = useNavigator<typeof navigator>();
  const state = useStackState();
  const items = [
    ["general", "General"],
    ["appearance", "Appearance"],
    ["form", "Long form (keyboard test)"],
  ] as const;
  return (
    <PageScroll>
      <Bar title={entry.title} />
      <div className="list">
        {items.map(([name, label]) => {
          const href = nav.href(name);
          return (
            <Link key={name} to={href} aria-current={state.path === href ? "page" : undefined}>
              {label}
            </Link>
          );
        })}
      </div>
    </PageScroll>
  );
}

function SettingsDetail({ entry }: { readonly entry: Entry }): ReactNode {
  return (
    <PageScroll>
      <Bar title={entry.title} />
      <div className="content">
        <div className="msg">
          {entry.title} settings. On a wide screen this is in the main region, so there is no back button: its parent is
          on the left.
        </div>
      </div>
    </PageScroll>
  );
}

function FormPage({ entry }: { readonly entry: Entry }): ReactNode {
  const fields = [
    "Name",
    "Email",
    "Phone",
    "Company",
    "Job title",
    "City",
    "Address",
    "Postal code",
    "Website",
    "Notes A",
    "Notes B",
    "Notes C",
    "Notes D",
    "Notes E",
  ];
  return (
    <PageScroll>
      <Bar title={entry.title} />
      <form className="content" onSubmit={(e) => e.preventDefault()}>
        {fields.map((label, i) => (
          <label className="field" key={label} data-field="">
            <span>{label}</span>
            {i === 6 ? (
              <textarea rows={3} />
            ) : (
              <input
                type={i === 1 ? "email" : i === 2 ? "tel" : i === 8 ? "url" : "text"}
                enterKeyHint={i === fields.length - 1 ? "done" : "next"}
              />
            )}
          </label>
        ))}
        <button type="submit" className="btn primary">
          Save
        </button>
      </form>
    </PageScroll>
  );
}

function NotFound(): ReactNode {
  const nav = useNavigator<typeof navigator>();
  return (
    <div className="empty">
      <div>
        Page not found · <Link to={nav.href("agents")}>Back to sessions</Link>
      </div>
    </div>
  );
}

// ---- overlays ------------------------------------------------------------------------------

const NewSession: OverlayComponent = ({ close }) => {
  const nav = useNavigator<typeof navigator>();
  return (
    <form
      className="sheet"
      onSubmit={(e) => {
        e.preventDefault();
        // Close first, so Back from the new page does not reopen the form.
        close();
        nav.to("session", { sessionId: "1" });
      }}
    >
      <h2>New session</h2>
      <input placeholder="Session name…" aria-label="Session name" enterKeyHint="next" />
      <textarea rows={2} placeholder="First message…" aria-label="First message" />
      <div className="row">
        <button type="submit" className="btn primary">
          Create
        </button>
        <button type="button" className="btn" onClick={() => nav.openOverlay("confirm")}>
          Open another layer
        </button>
        <button type="button" className="btn" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
};

const Confirm: OverlayComponent = ({ close }) => (
  <div className="sheet">
    <h2>Are you sure?</h2>
    <p>This is the second overlay. Esc or the browser's back button closes only this one.</p>
    <div className="row">
      <button type="button" className="btn primary" onClick={close}>
        OK
      </button>
    </div>
  </div>
);

// ---- routes: the whole navigation of the app ------------------------------------------------

const routes = defineRoutes(
  {
    agents: { path: "/agents", root: true, slot: "list", title: "Sessions", view: AgentsPage },
    session: {
      path: "/agents/s/:sessionId",
      slot: "main",
      title: (p) => sessionTitle(p.sessionId),
      view: SessionPage,
    },
    sessionInfo: {
      path: "/agents/s/:sessionId/info",
      slot: "aside",
      phone: "cover",
      title: "Details",
      view: SessionInfoPage,
    },
    settings: { path: "/settings", root: true, slot: "list", title: "Settings", view: SettingsPage },
    general: { path: "/settings/general", slot: "main", title: "General", view: SettingsDetail },
    appearance: { path: "/settings/appearance", slot: "main", title: "Appearance", view: SettingsDetail },
    form: { path: "/settings/form", slot: "main", title: "Long form", view: FormPage },
  },
  {
    overlays: {
      "new-session": { title: "New session", view: NewSession },
      confirm: { title: "Confirm", view: Confirm },
    },
  },
);

const navigator = createNavigator(routes, {
  history: routerHistory(
    // In the hash, as the demo is one file. `createHashHistory` would add what is before the hash, such as `?r=2`.
    createBrowserHistory({
      createHref: (url) => `#${url}`,
      parseLocation: () => parseHref(window.location.hash.slice(1) || "/", window.history.state),
    }),
  ),
  redirect: (r) => (r.path === "/" ? "/agents" : undefined),
});

// ---- shell ---------------------------------------------------------------------------------

const tabs = [
  ["agents", "Sessions"],
  ["settings", "Settings"],
] as const;

function Tabs(props: { readonly className: string }): ReactNode {
  const state = useStackState();
  return (
    <nav className={props.className}>
      {tabs.map(([name, label]) => (
        <Link key={name} to={navigator.href(name)} aria-current={state.stack[0]?.name === name ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

function Debug(): ReactNode {
  const state = useStackState();
  const mode = useMode();
  return (
    <div className="debug" style={{ right: `calc(8px + ${inset("right")})`, top: `calc(60px + ${inset("top")})` }}>
      {mode} · {state.transition.kind}/{state.transition.source} · {state.stack.map((e) => e.name).join(" › ")}
      {state.overlays.length > 0 && ` + ${state.overlays.map((o) => o.id).join(", ")}`}
    </div>
  );
}

function Shell(): ReactNode {
  const mode = useMode();
  const state = useStackState();
  return (
    <div className={`app ${mode === "stack" ? "phone" : "wide"}`}>
      <div className="body">
        {state.notFound ? (
          <NotFound />
        ) : mode === "stack" ? (
          // The tab bar floats over the root page and moves with it; its last row scrolls clear of the bar.
          <StackView tabBar={<Tabs className="tabs" />} tabBarHeight="var(--tabs-height)" />
        ) : (
          <SplitView
            layout={(slots) => (
              <div className={`split ${slots.aside ? "with-aside" : ""}`}>
                <Tabs className="rail" />
                <section>{slots.list}</section>
                <section>{slots.main ?? <div className="empty">Pick one</div>}</section>
                {slots.aside && <section>{slots.aside}</section>}
              </div>
            )}
          />
        )}
      </div>
      <OverlayHost />
      <Debug />
    </div>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <StackProvider navigator={navigator}>
        <Shell />
      </StackProvider>
    </StrictMode>,
  );
}
