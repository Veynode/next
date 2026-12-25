import { GITHUB } from "../links";
import { Command } from "../parts/Command";
import { Sticker } from "../parts/Sticker";

export function SelfHosting() {
  return (
    <>
      <div className="own">
        <div className="scene" id="own">
          <div className="pin">
            <div className="wrap" style={{ width: "100%" }}>
              <div className="head" style={{ margin: 0 }}>
                <h1>Host all of it yourself, the relay too</h1>
                <p className="lead">
                  Your devices find each other through a gateway. Use ours, or run your own with one command. Either
                  way, what they say is encrypted from end to end.
                </p>
              </div>
              <div className="map">
                <ul>
                  <li data-a="0">
                    <Sticker name="laptop" />
                    MacBook Pro
                  </li>
                  <li data-a="1">
                    <Sticker name="server" />
                    Linux box
                  </li>
                  <li data-a="2">
                    <Sticker name="mini" />
                    Mac mini
                  </li>
                </ul>
                <div className="gate">
                  <b>Your gateway</b>
                  Knows which devices you have. Cannot read what they say.
                </div>
                <ul>
                  <li data-b="0">
                    <Sticker name="tabs" />
                    Your phone
                  </li>
                  <li data-b="1">
                    <Sticker name="globe" />A browser anywhere
                  </li>
                </ul>
              </div>
              <Command text="vn start --gateway --gateway-url https://gateway.example.com" />
            </div>
          </div>
        </div>
      </div>
      <section className="wrap" id="topic">
        <h2>Set up your gateway</h2>
        <ol>
          <li>
            Start it with the line above, on a computer that your devices can reach. It listens on{" "}
            <code>127.0.0.1:11480</code>.
          </li>
          <li>
            Put https in front of it, with Caddy (<code>reverse_proxy 127.0.0.1:11480</code>) or a tunnel. Without https
            a browser gives a page no keys, and nothing can be encrypted.
          </li>
          <li>Open its address in a browser and make your account there. It brings the whole web app.</li>
          <li>
            On each computer, paste the line it shows, or run this:
            <Command text="vn login --server https://gateway.example.com" />
          </li>
        </ol>

        <h2>Good to know</h2>
        <ul>
          <li>
            To keep others out, set <code>VEYNODE_ACCOUNT_OPEN_SIGNUP=0</code> when you start it. Then only the first
            account can be made.
          </li>
          <li>
            It sends no mail. The link for a new password is in <code>vn logs</code>.
          </li>
          <li>
            <code>vn start --no-gateway</code> ends it.
          </li>
          <li>
            A gateway cannot read what your devices say, but it brings the web app that you type your password into. So
            use only one whose owner you trust.
          </li>
          <li>
            It also runs in a container. <a href={`${GITHUB}#a-gateway-of-your-own`}>The commands for that</a>.
          </li>
        </ul>

        <h2>Do you need one?</h2>
        <p>
          On one computer you need no gateway at all. With several, ours at veynode.com is free and sees which devices
          connect, but not your chats or your code. <a href="/privacy">All that it sees</a>. Take your own if you would
          rather not depend on us for that.
        </p>
      </section>
    </>
  );
}
