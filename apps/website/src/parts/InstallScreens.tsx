import { Phone, StatusBar } from "./Phone";
import { Icon, Sticker } from "./Sticker";

/** The app as it is behind a browser's own things, light or dark as the page is. */
export const Page = ({ isWide }: { isWide?: boolean }) =>
  ["light", "dark"].map((theme) => (
    <img
      key={theme}
      className={`page ${theme}`}
      src={`/pictures/${theme}-${isWide ? "wide-overview" : "phone-home"}.webp`}
      alt=""
      loading="lazy"
      decoding="async"
    />
  ));

const Who = () => (
  <div className="who">
    <img src="/icon-192.png" alt="" />
    <span>
      <b>Veynode</b>
      veynode.com
    </span>
  </div>
);

/** Safari's menu on a Mac, cut to what matters. */
export const SafariFile = () => (
  <div className="bit" aria-hidden="true">
    <div className="menus">
      <b>Safari</b>
      <span className="on">File</span>
      <span>Edit</span>
      <span>View</span>
      <span>History</span>
    </div>
    <div className="drop mac">
      <span>New Window</span>
      <span>Close Tab</span>
      <span>Save As…</span>
      <span className="here">Add to Dock…</span>
      <span>Print…</span>
    </div>
  </div>
);
export const SafariAdd = () => (
  <div className="bit" aria-hidden="true">
    <div className="ask middle">
      <b>Add to Dock</b>
      <Who />
      <div className="ends">
        <span>Cancel</span>
        <b className="here">Add</b>
      </div>
    </div>
  </div>
);
export const Dock = () => (
  <div className="bit" aria-hidden="true">
    <div className="shelf">
      <Sticker name="folder" />
      <Sticker name="globe" />
      <img className="here" src="/icon-192.png" alt="" />
      <Sticker name="terminal" />
    </div>
  </div>
);

const ChromeWindow = ({ isHere }: { isHere?: boolean }) => (
  <div className="window end">
    <div className="tools">
      <Icon name="reload" />
      <div className="field">
        <span>veynode.com/next</span>
        {/* A screen with an arrow into it. */}
        <svg
          className={`ic ${isHere ? "here" : ""}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 4H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2M8 21h8M18 3v7m-3-3 3 3 3-3" />
        </svg>
        <Icon name="star" />
      </div>
      <Icon name="dots" />
    </div>
    <Page isWide />
  </div>
);
export const ChromeBar = () => (
  <div className="bit" aria-hidden="true">
    <ChromeWindow isHere />
  </div>
);
export const ChromeAsks = () => (
  <div className="bit" aria-hidden="true">
    <ChromeWindow />
    <div className="ask">
      <b>Install app</b>
      <Who />
      <div className="ends">
        <span>Cancel</span>
        <b className="here">Install</b>
      </div>
    </div>
  </div>
);

/** Chrome on an Android phone: our card, Chrome's own question, or its menu. */
export const Droid = ({ shows }: { shows: "card" | "question" | "menu" }) => (
  <Phone className="android">
    <div className="droid" aria-hidden="true">
      <StatusBar />
      <div className="address">
        <span>veynode.com/next</span>
        <Icon name="dots" />
      </div>
      <Page />
      {shows === "card" && (
        <div className="offer">
          <img src="/icon-192.png" alt="" />
          <span>On your Home Screen</span>
          <b className="here">Add</b>
        </div>
      )}
      {shows === "question" && (
        <>
          <i className="veil" />
          <div className="over question">
            <b>Install app</b>
            <div>
              <img src="/icon-192.png" alt="" />
              Veynode
            </div>
            <p>
              <span>Cancel</span>
              <span className="here">Install</span>
            </p>
          </div>
        </>
      )}
      {shows === "menu" && (
        <div className="over menu">
          <span>New tab</span>
          <span>History</span>
          <span>Find in page</span>
          <span>Translate…</span>
          <span className="here">Install and create shortcut</span>
          <span>Desktop site</span>
          <span>Settings</span>
        </div>
      )}
    </div>
  </Phone>
);
