import type { ReactNode } from "react";

import { Live } from "../parts/Live";
import { Phone } from "../parts/Phone";
import { Sticker, type StickerName } from "../parts/Sticker";

const TABS: { shows: string; sticker: StickerName; name: ReactNode }[] = [
  { shows: "web", sticker: "globe", name: "Your app" },
  { shows: "git", sticker: "git", name: "Git" },
  {
    shows: "ios",
    sticker: "swift",
    name: (
      <span>
        iOS<em> simulator</em>
      </span>
    ),
  },
  {
    shows: "android",
    sticker: "kotlin",
    name: (
      <span>
        Android<em> simulator</em>
      </span>
    ),
  },
];

/** The tabs beside a chat, on a computer and on a phone at once. */
export function Bench() {
  return (
    <>
      <div className="scene" id="bench">
        <div className="pin">
          <div className="wrap" style={{ width: "100%" }}>
            <div className="show">
              <div className="tabs" role="tablist" aria-label="What is open beside the chat">
                {TABS.map(({ shows, sticker, name }, n) => (
                  <button key={shows} role="tab" aria-selected={n === 0} tabIndex={n === 0 ? 0 : -1} data-t={shows}>
                    <span className="slot">
                      <Sticker name={sticker} />
                    </span>
                    {name}
                  </button>
                ))}
              </div>
              <div className="persp">
                <div className="stage">
                  <div className="screen">
                    <Live id="bench" shows="web" label="Veynode on a computer" />
                  </div>
                  <Phone>
                    <Live id="bench-phone" shows="web" label="Veynode on a phone" isPhone />
                  </Phone>
                </div>
              </div>
              <p className="try">
                <span>The app itself, with a made-up project. Click anything, or ask:</span>
                <button data-ask="Make the heading blue">Make the heading blue</button>
                <button data-ask="A larger button, please">A larger button</button>
              </p>
            </div>
          </div>
        </div>
      </div>
      <div className="wrap">
        <p className="cap">
          <b>Every chat has tabs beside it:</b> web pages, Git, simulators, terminals, files, whole desktops. The agent
          sees what you see there, and what you do on the laptop is on the phone as well.
        </p>
      </div>
    </>
  );
}
