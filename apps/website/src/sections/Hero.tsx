import { InstallCommand } from "../parts/Command";
import { Glow } from "../parts/Glow";

export function Hero() {
  return (
    <div className="wrap hero" id="hero">
      <Glow />
      <h1>One ADE for all your computers</h1>
      <p className="lead">
        Run Claude Code, Codex and other coding agents on your Mac, Windows and Linux computers. Work with all of them
        from any browser, or from your phone.
      </p>
      <InstallCommand />
      <p className="soft" style={{ fontSize: 15 }}>
        Free and open source, in beta. <a href="/install">How to install it, step by step</a>
      </p>
    </div>
  );
}
