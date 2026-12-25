/* In the head of each frame, before the app: it talks to the node in the page around it, and behaves in a page that scrolls. */
{
  const site = parent,
    demo = site.demo,
    phone = (window.__phone = new URLSearchParams(location.search).get("on") === "phone"),
    q = new URLSearchParams(location.search);
  // A website does not ask for the microphone, also not for the names of the loudspeakers.
  try {
    delete Navigator.prototype.mediaDevices;
  } catch {}
  if (q.get("theme"))
    try {
      localStorage.setItem("veynode-demo-theme", JSON.stringify(q.get("theme")));
    } catch {}
  // What an app says once to who has it at home is not for here.
  try {
    localStorage.setItem("veynode-demo-phone-offered", "true");
    // The screen of another computer is wide.
    if ((q.get("to") || "").includes("across")) localStorage.setItem("veynode-demo-bench-share", "0.62");
    else localStorage.removeItem("veynode-demo-bench-share");
  } catch {}
  history.replaceState(null, "", __BASE__ + (q.get("to") || "overview").replace(/^\//, ""));
  window.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    binaryType = "";
    onmessage = null;
    onclose = null;
    constructor(url) {
      this.end = demo.connect(
        new URL(url, location.href).searchParams.get("computer") || undefined,
        (data) => this.onmessage?.({ data }),
        phone,
        q.get("to") || "",
      );
    }
    send(data) {
      this.end.hear(data);
    }
    close() {
      this.end.close();
    }
  };
  try {
    Object.defineProperty(window, "indexedDB", { value: undefined });
  } catch {}
  if (navigator.serviceWorker)
    try {
      Object.defineProperty(navigator, "serviceWorker", { value: undefined });
    } catch {}
  if (phone) {
    const room = new CSSStyleSheet();
    room.replaceSync(":root{--in-top:59px;--in-bottom:34px}");
    document.adoptedStyleSheets = [room];
  }
  {
    const real = matchMedia.bind(window);
    window.matchMedia = (text) =>
      real(
        text
          .replace(/\(pointer: ?coarse\)|\(hover: ?none\)/g, "(max-width:600px)")
          .replace(/\(pointer: ?fine\)|\(hover: ?hover\)/g, "(min-width:601px)"),
      );
  }
  /* Nothing here takes the focus or moves the page around it before the person has pressed something here. */
  let used = false;
  const stay = (run) =>
    function (...args) {
      const y = site.scrollY;
      const out = run.apply(this, args);
      if (site.scrollY !== y) site.scrollTo({ top: y, behavior: "instant" });
      return out;
    };
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (how) {
    if (used) stay(focus).call(this, { ...how, preventScroll: true });
  };
  Element.prototype.scrollIntoView = stay(Element.prototype.scrollIntoView);
  const hold = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = function (id) {
    try {
      hold.call(this, id);
    } catch {}
  };
  addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isTrusted) return;
      used = true;
      site.dispatchEvent(new site.CustomEvent("demo-used", { detail: window }));
    },
    true,
  );
  document.documentElement.addEventListener("pointerleave", () => {
    wheels = false;
  });
  /* The wheel moves the page around it, until something here was pressed. Then what can scroll here does so first. */
  let wheels = false;
  addEventListener(
    "pointerdown",
    (e) => {
      if (e.isTrusted) wheels = true;
    },
    true,
  );
  addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey) return;
      if (wheels)
        for (let at = e.target; at instanceof Element; at = at.parentElement) {
          if (at.matches("canvas, iframe")) return;
          const s = getComputedStyle(at);
          if (!/auto|scroll/.test(s.overflowY) || at.scrollHeight <= at.clientHeight + 1) continue;
          if (e.deltaY < 0 ? at.scrollTop > 0 : at.scrollTop < at.scrollHeight - at.clientHeight - 1) return;
        }
      e.preventDefault();
      e.stopImmediatePropagation();
      site.scrollBy({ top: e.deltaY, behavior: "instant" });
    },
    { passive: false, capture: true },
  );
  addEventListener("message", (e) => {
    if (typeof e.data?.demoWheel === "number") site.scrollBy({ top: e.data.demoWheel, behavior: "instant" });
  });
}
