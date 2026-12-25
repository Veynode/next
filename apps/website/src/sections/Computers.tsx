import type { CSSProperties } from "react";

import { Live } from "../parts/Live";
import { Sticker } from "../parts/Sticker";

/** x: where its picture ends in the overview, in hundredths of the width. */
const COMPUTERS = [
  { sticker: "laptop", name: "MacBook Pro", x: 44.3 },
  { sticker: "server", name: "Linux box", x: 70.7 },
  { sticker: "mini", name: "Mac mini", x: 97.1 },
] as const;

export function Computers() {
  return (
    <div className="scene" id="computers">
      <div className="pin">
        <div className="names">
          <h2>The laptop, the Linux box and the Mac mini in one list</h2>
          <div className="row">
            {COMPUTERS.map(({ sticker, name }) => (
              <div key={sticker}>
                <i data-from={sticker}>
                  <Sticker name={sticker} />
                </i>
                {name}
              </div>
            ))}
          </div>
          <p className="lead">
            Veynode runs on each computer, and your code and logins stay there. Open one of them, and its whole desktop
            is yours. <a href="/several-computers">How to put them together</a>
          </p>
        </div>
        <div className="board">
          <div className="screen">
            <Live id="overview" shows="overview" label="The overview of three computers" />
          </div>
          {COMPUTERS.map(({ sticker, x }) => (
            <i key={sticker} data-to={sticker} style={{ "--x": x, "--y": 8.9 } as CSSProperties} />
          ))}
        </div>
      </div>
    </div>
  );
}
