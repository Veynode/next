import { Live } from "../parts/Live";

const ASKS = ["Try it on @Linux box too", "And on the @Mac mini"];

/** One agent, and the screens of the other computers. The app itself, where an @ has them. */
export function Across() {
  return (
    <section className="wrap" id="across">
      <div className="head">
        <h2>Type @ and name another computer</h2>
        <p className="lead">
          The agent on your MacBook can use the apps on your Linux box or your Mac mini. It asks you first, and you
          watch its pointer at work beside the chat.
        </p>
      </div>
      <div className="screen">
        <Live id="across" shows="across" label="A chat on one computer that uses another" />
      </div>
      <p className="try">
        <span>Take one from the list, or ask right away:</span>
        {ASKS.map((ask) => (
          <button key={ask} data-across={ask}>
            {ask}
          </button>
        ))}
      </p>
    </section>
  );
}
