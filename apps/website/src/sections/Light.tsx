import { Sticker } from "../parts/Sticker";

export function Light() {
  return (
    <section className="wrap" id="light">
      <div className="two">
        <div>
          <h2>Light enough to forget about</h2>
          <p className="lead" style={{ marginTop: 18 }}>
            Veynode runs in the background of a computer that already has compilers, simulators and agents to feed. So
            there is no browser packed into it: the interface uses the one you have.
          </p>
        </div>
        <div className="flip">
          <div className="turns">
            <div className="front">
              <div className="big">
                87<small>MB</small>
              </div>
              <p className="soft">for Veynode's own program, with six chats open.</p>
              <button aria-label="How this was measured">i</button>
            </div>
            <div className="behind" inert>
              <h3>How we measured</h3>
              <p>
                The memory footprint that macOS reports for the one program that runs in the background. An Apple
                silicon Mac, December 2026, six chats open. Each agent has a small program of its own that connects it,
                at about 72 MB.
              </p>
              <button aria-label="Back to the number">i</button>
            </div>
          </div>
        </div>
      </div>
      <div className="sum">
        <label htmlFor="agents">
          <b id="many">3 agents at once</b>
          <input id="agents" type="range" min="1" max="8" defaultValue="3" />
        </label>
        <div className="bar" aria-hidden="true" />
        <p className="soft">
          <output id="total" htmlFor="agents">
            303 MB
          </output>{" "}
          for Veynode and its connections, at about 72 MB for each agent. What the agents use themselves comes on top,
          as it does anywhere.
        </p>
      </div>
      <div className="quiet">
        <div>
          <h3>
            <Sticker name="config" />
            Your agents stay as they are
          </h3>
          <p className="soft">
            No hooks, no skills and no changed settings in Claude Code or Codex. Start one elsewhere and it knows
            nothing of Veynode.
          </p>
        </div>
        <div>
          <h3>
            <Sticker name="home" />
            No window to keep open
          </h3>
          <p className="soft">It starts when you log in. Close the browser and the work goes on.</p>
        </div>
        <div>
          <h3>
            <Sticker name="monitor" />A window if you want one
          </h3>
          <p className="soft">
            <code>vn desktop</code> opens Veynode in its own. That one brings Electron, and only then.
          </p>
        </div>
      </div>
    </section>
  );
}
