import { Live } from "../parts/Live";
import { Phone, StatusBar } from "../parts/Phone";
import { Sticker } from "../parts/Sticker";
import { Safari } from "./Safari";

const ICONS = [
  ["calendar", "Calendar"],
  ["camera", "Camera"],
  ["cloud", "Weather"],
  ["folder", "Files"],
  ["picture", "Photos"],
  ["cards", "Cards"],
] as const;

const FACTS = [
  ["It opens at once", "The app is kept on the device, so it starts before the network has answered."],
  ["It updates itself", "A new version loads in the background, and never while words of yours are unsent."],
  [
    "It moves like an app",
    "Swipe back, a grid of tabs, menus that follow the finger, and a keyboard that covers nothing.",
  ],
  ["It can call you", "Notifications and a number on the icon, also while it is closed."],
] as const;

/** A phone that is unlocked, installs the app from Safari, is called by it and opens it. */
export function Install() {
  return (
    <div className="scene" id="pwa">
      <div className="pin">
        <div className="wrap two" style={{ width: "100%" }}>
          <Phone className="hand">
            <div className="home">
              <i className="paper" />
              <div className="icons" id="icons">
                {ICONS.map(([sticker, name]) => (
                  <span key={name}>
                    <Sticker name={sticker} />
                    {name}
                  </span>
                ))}
                <span id="browser">
                  <Sticker name="globe" />
                  Browser
                </span>
                <button id="launch" className="none" aria-label="Open Veynode">
                  <img src="/icon-192.png" alt="" width="64" height="64" />
                  <em className="badge">1</em>
                  Veynode
                </button>
              </div>
              <i className="dim" />
            </div>
            <Safari />
            <div className="lock">
              <time>9:41</time>
              <small>Thursday, December 24</small>
              <div className="slide">
                <b>slide to unlock</b>
                <button id="knob" aria-label="Slide to unlock">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="opens">
              <Live id="pwa" shows="home" label="Veynode, opened from the Home Screen" isPhone />
              <StatusBar />
              <i className="art" />
              <button className="homebar" aria-label="Go to the Home Screen" />
            </div>
            <button className="ban" tabIndex={-1}>
              <img src="/icon-192.png" alt="" />
              <span>
                <b>
                  Publish the preview<i>now</i>
                </b>
                <em>Waits for you: bun run build && bun run deploy --preview</em>
              </span>
            </button>
            <i className="finger" />
          </Phone>
          <div>
            <h1>An app without the app store</h1>
            <p className="lead" style={{ marginTop: 18 }}>
              <span>
                Open the page and add it to the Home Screen, or to the Dock. The phone, the tablet and the laptop then
                have the same app, each in a shape that fits.
              </span>{" "}
              <a href="#add">Step by step for each</a>.
            </p>
            <p className="say" aria-live="polite">
              <i>1</i>
              <span>Open the page in Safari</span>
            </p>
            <dl className="facts">
              {FACTS.map(([title, text]) => (
                <div key={title}>
                  <dt>{title}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
