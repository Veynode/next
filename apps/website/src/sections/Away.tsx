import type { ReactNode } from "react";

import { Live } from "../parts/Live";
import { Phone } from "../parts/Phone";
import { Sticker, type StickerName } from "../parts/Sticker";

const STEPS: { sticker: StickerName; title: string; text: ReactNode }[] = [
  {
    sticker: "monitor",
    title: "A desktop and its trackpad",
    text: "Your finger moves the pointer and never covers it. Two fingers scroll.",
  },
  {
    sticker: "camera",
    title: "Point at what is wrong",
    text: (
      <>
        Open the page from <code>localhost</code>, tap an element and say what to change.
      </>
    ),
  },
  {
    sticker: "swift",
    title: "A simulator in your pocket",
    text: "The iPhone or Android simulator runs on your computer. You touch it from here.",
  },
  {
    sticker: "tabs",
    title: "Every tab came along",
    text: "Terminal, Git, files and Apps stand as you left them at the desk.",
  },
];

export function Away() {
  return (
    <div className="scene" id="away">
      <div className="pin">
        <div className="wrap two" style={{ width: "100%" }}>
          <div>
            <h2>Leave the desk. Take the whole computer with you.</h2>
            <p className="lead" style={{ marginTop: 18 }}>
              Reading a chat on a phone is the easy part. This is the rest of the work, and the phone here is live: use
              it.
            </p>
            <ol className="steps">
              {STEPS.map(({ sticker, title, text }, n) => (
                <li key={sticker} className={n === 0 ? "on" : ""}>
                  <button data-step={n}>
                    <Sticker name={sticker} />
                    <span>
                      <b>{title}</b>
                      <small>{text}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="more">
              <a href="/claude-code-on-phone">Claude Code on a phone, step by step</a>
              <a href="/remote-desktop">How the remote desktop works</a>
            </p>
          </div>
          <Phone className="hand">
            <Live id="hand" shows="desk" label="Veynode on a phone" isPhone />
            <i className="finger" aria-hidden="true" />
          </Phone>
        </div>
      </div>
    </div>
  );
}
