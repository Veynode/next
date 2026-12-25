import { APP } from "../links";
import { Command } from "../parts/Command";
import { PhonePicture } from "../parts/PhonePicture";
import { type Row, Ways } from "../parts/Ways";

const SERVE = "https://tailscale.com/kb/1312/serve";
const FUNNEL = "https://tailscale.com/kb/1223/funnel";
const QUICK = "https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/";
const NGROK = "https://ngrok.com/docs/pricing-limits/free-plan-limits";
const VITE = "https://vite.dev/config/server-options";
const SECURE = "https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts";

const ROWS: Row[] = [
  [
    "Who can open it",
    "Only you, signed in",
    "Everybody in the same network",
    ["The devices in your Tailscale network", SERVE],
    ["Anyone with the address", QUICK],
    "Anyone with the address",
  ],
  ["Away from home", "Yes", "No", "Yes", "Yes", "Yes"],
  ["https", "Not needed: the page stays on localhost", "No", ["Yes, once switched on", SERVE], "Yes", "Yes"],
  ["To install on the phone", "Nothing", "Nothing", "Tailscale", "Nothing", "Nothing"],
  ["Which browser draws it", "Chromium on the computer", "The phone's", "The phone's", "The phone's", "The phone's"],
  [
    "Limits",
    "It is a picture of the page, so it needs a steady line",
    "Your firewall, and guest networks that keep devices apart",
    "Each device has to join first",
    ["200 requests at once, no Server-Sent Events, a new address each time", QUICK],
    ["Free: 1 GB and 20,000 requests a month, and a warning page first", NGROK],
  ],
];

/** What it says of the others is from their docs: read them again before it changes. */
export function LocalhostOnPhone() {
  return (
    <main className="wrap" id="topic">
      <h1>Open localhost on your phone</h1>
      <p className="lead">
        On a phone, <code>localhost</code> is the phone itself, so the address from your computer does not work there.
        In the same Wi-Fi, start the dev server with <code>--host</code> and open the computer's IP address. From
        anywhere, for yourself, take Tailscale Serve. To show the page to somebody else, take a Cloudflare quick tunnel
        or ngrok. If a coding agent builds the page and you want to tell it what to change, take Veynode.
      </p>
      <p className="soft">
        We make Veynode. What we say about the others is from their docs, read on 26 December 2026.
      </p>

      <h2>The five ways</h2>
      <Ways
        label="Five ways to open localhost on a phone"
        names={["Veynode", "Same Wi-Fi", "Tailscale Serve", "Cloudflare quick tunnel", "ngrok"]}
        rows={ROWS}
      />

      <h2>In the same Wi-Fi</h2>
      <ol>
        <li>
          Let the dev server listen to the network and not only to the computer itself. With Vite:
          <Command text="npm run dev -- --host" />
        </li>
        <li>
          Vite then prints an address under Network, such as <code>http://192.168.1.20:5173</code>. Open that on the
          phone.
        </li>
      </ol>
      <p>
        This is plain http, and a browser gives such a page <a href={SECURE}>no service worker, camera or location</a>.
        To try those, take one of the ways with https. Stop the server when you are in a café: everybody in that network
        can open it.
      </p>

      <h2>With Tailscale</h2>
      <p>With Tailscale on both devices, for a server on port 3000:</p>
      <Command text="tailscale serve 3000" />
      <p>
        It prints an https address that only your own network opens. <code>tailscale funnel 3000</code> is the public
        one: <a href={FUNNEL}>anybody on the internet</a> can open that.
      </p>

      <h2>With a Cloudflare quick tunnel</h2>
      <Command text="cloudflared tunnel --url http://localhost:3000" />
      <p>
        It needs no account and prints an address that ends in trycloudflare.com. Cloudflare says that{" "}
        <a href={QUICK}>quick tunnels are for testing and development</a>.
      </p>

      <h2>With ngrok</h2>
      <Command text="ngrok http 3000" />
      <p>
        On the free plan, a browser shows <a href={NGROK}>a warning page</a> before yours. After a press on Visit it
        stays away for seven days.
      </p>

      <h2>With Veynode</h2>
      <div className="beside">
        <div>
          <ol>
            <li>
              Put the computer into your account at <a href={APP}>veynode.com/next</a>.{" "}
              <a href="/install">Step by step</a>. For web pages it needs Chrome, Edge, Brave or Chromium there.
            </li>
            <li>On the phone, open the same address and the chat with your agent.</li>
            <li>
              Open a web page in a tab beside the chat and type <code>localhost:3000</code>. That is the computer's,
              also when you are far away.
            </li>
            <li>Tap what is wrong in the page and say what to change. The agent gets the element with your words.</li>
          </ol>
          <p>
            The page runs in a browser on the computer, in the size of your phone, and you see and touch its picture. So
            the dev server stays as it is: no <code>--host</code>, no tunnel and no public address.
          </p>
        </div>
        <PhonePicture shows="web" says="A page from localhost on the computer, on a phone beside the chat" />
      </div>

      <h2>When Veynode is the wrong one</h2>
      <ul>
        <li>
          To check how Safari on an iPhone draws a page: Veynode shows what Chromium draws. Take one of the other four,
          which open it in the phone's own browser.
        </li>
        <li>To show the page to a client or a colleague: a Veynode account is for one person. Take a tunnel.</li>
        <li>To receive webhooks: take ngrok or Cloudflare.</li>
        <li>Only to look at a page now and then, without an agent: the same Wi-Fi is less to set up.</li>
      </ul>

      <h2>Questions</h2>
      <details open>
        <summary>Vite says "Blocked request. This host is not allowed"</summary>
        <p>
          Vite answers to localhost and IP addresses only, and a tunnel comes with a name of its own. Add that name to{" "}
          <a href={VITE}>server.allowedHosts</a>, such as <code>.ts.net</code> or <code>.trycloudflare.com</code>. Do
          not set it to <code>true</code>: Vite warns that any website could then send requests to your dev server.
        </p>
      </details>
      <details>
        <summary>The phone does not reach the IP address. Why?</summary>
        <p>
          Most often the server listens on localhost only, the computer's firewall asks and nobody answered, or the
          phone is in a guest network or on mobile data.
        </p>
      </details>
      <details>
        <summary>Is a public address dangerous?</summary>
        <p>
          A dev server is not made for strangers: it can show source code and error pages. Close the tunnel when you are
          done, and take a way that only you can open when nobody else has to see it.
        </p>
      </details>
      <details>
        <summary>Can I use Claude Code from the phone as well?</summary>
        <p>
          Yes. <a href="/claude-code-on-phone">Three ways, step by step</a>.
        </p>
      </details>
    </main>
  );
}
