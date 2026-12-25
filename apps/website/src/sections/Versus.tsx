import type { ReactNode } from "react";

import { GITHUB, NPM } from "../links";

/** The versions that were read. The links below lead to exactly these. */
const ORCA = "https://github.com/stablyai/orca/blob/v1.4.322";
const ORCA_DOCS = `${ORCA}/docs/site/content/docs`;
const T3 = "https://github.com/pingdotgg/t3code/blob/v0.1.17";

/** A sentence, and where it comes from. */
type Said = [text: string, from?: string];
const NOT_FOUND: Said = ["Not in its docs"];

const ROWS: [what: string, ours: Said, orca: Said, t3: Said][] = [
  [
    "Made for",
    ["All your computers in one list, in a browser"],
    ["One desktop app with many agents side by side", `${ORCA_DOCS}/ways-to-run.mdx`],
    ["One server, driven from desktop, web and phone", `${T3}/docs/user/install.md`],
  ],
  [
    "Price",
    ["Free, any number of computers"],
    ["Free. Some hosted features need an account", `${ORCA_DOCS}/mobile.mdx`],
    [
      "Free, with 3 host computers over T3 Connect. 10 or 100 with a paid T3 Chat plan",
      `${T3}/docs/user/remote-access.md`,
    ],
  ],
  ["Licence", ["AGPL-3.0", `${GITHUB}/blob/main/LICENSE`], ["MIT", `${ORCA}/LICENSE`], ["MIT", `${T3}/LICENSE`]],
  [
    "Usage data",
    ["None is collected", "/privacy"],
    ["On for new installs. Off in Settings, or with DO_NOT_TRACK=1", `${ORCA_DOCS}/telemetry.mdx`],
    [
      "On. Off with an environment variable such as DO_NOT_TRACK=1; nightly builds also have a switch in Settings",
      `${T3}/docs/user/telemetry.md`,
    ],
  ],
  [
    "Encryption between your devices",
    ["End to end. The gateway sees which devices connect, not what they say", "/privacy"],
    [
      "End to end between paired devices. Its service sees some metadata",
      `${ORCA}/src/shared/remote-runtime/e2ee/paired-e2ee-client-handshake.ts`,
    ],
    ["TLS on each part of the way, through a Cloudflare tunnel", `${T3}/docs/internals/06_t3-connect.md`],
  ],
  [
    "Without the maker's servers",
    ["A gateway of your own, with one command", `${GITHUB}#a-gateway-of-your-own`],
    ["A direct connection, over your network or Tailscale", `${ORCA_DOCS}/remote-servers.mdx`],
    [
      "A direct connection, over your network or Tailscale. Its relay needs a deployment and builds of your own",
      `${T3}/docs/operations/02_connect-setup.md`,
    ],
  ],
  [
    "On a phone",
    ["Web app on the Home Screen. No app in the stores"],
    ["Apps for iOS and Android, in beta", `${ORCA_DOCS}/mobile.mdx`],
    ["Apps for iOS and Android", `${T3}/docs/user/install.md`],
  ],
  [
    "The whole desktop of a computer, from elsewhere",
    ["Yes, also from a phone"],
    ["Not in its docs. Agents can use apps on it", `${ORCA_DOCS}/cli/computer-use.mdx`],
    NOT_FOUND,
  ],
  [
    "MCP Apps",
    ["In a chat, in a tab, or without a chat"],
    ["In Claude and Codex chats", `${ORCA_DOCS}/agents/native-chat.mdx`],
    ["In a thread, with Claude Code and Codex", `${T3}/docs/user/html-renders.md`],
  ],
  [
    "Phone simulators",
    ["iOS and Android, as two Apps you add"],
    ["iOS and Android, built in", `${ORCA}/src/main/emulator/android/android-avd-boot.ts`],
    ["iOS, Android and real Android phones, built in", `${T3}/docs/user/devices.md`],
  ],
  [
    "Bots for Slack and other places",
    ["No"],
    ["Yes, for Slack, Discord, GitHub, Linear and more", `${ORCA_DOCS}/bots/connectors.mdx`],
    NOT_FOUND,
  ],
  [
    "Runs on",
    ["macOS with Apple silicon, Windows 11, Linux"],
    ["macOS with Apple silicon or Intel, Windows, Linux", `${ORCA_DOCS}/install.mdx`],
    ["macOS with Apple silicon or Intel, Windows, Linux", `${T3}/docs/user/install.md`],
  ],
  [
    "Public since",
    ["December 2026, in beta"],
    ["March 2026", "https://github.com/stablyai/orca"],
    ["February 2026", "https://github.com/pingdotgg/t3code"],
  ],
];

const PICKS: [name: string, when: string[]][] = [
  [
    "Veynode",
    [
      "You have several computers and want all of them in one place",
      "You need the screen of a computer too, not only its agents",
      "You want no usage data collected, or a gateway of your own",
    ],
  ],
  [
    "Orca",
    [
      "You work at one desktop, with many agents in worktrees",
      "You want bots that take work from Slack or Linear",
      "You want what many people use already",
    ],
  ],
  [
    "T3 Code",
    [
      "You want a native app on your iPhone or Android phone",
      "You want one server and the same threads everywhere",
      "You test on real Android phones",
    ],
  ],
];

const cell = ([text, from]: Said): ReactNode => (from ? <a href={from}>{text}</a> : text);

/** Read the sources again, and change the versions and the date, before a cell changes. */
export function Versus() {
  return (
    <main className="wrap" id="versus">
      <h1>Veynode, Orca and T3 Code</h1>
      <p className="lead">
        All three are free to start with, open source, and run the coding agents you already pay for. Orca and T3 Code
        are older and have far more users. Veynode is for people with several computers who also want their whole
        desktops, no usage data, and a gateway they can run themselves.
      </p>
      <p className="soft">
        We make Veynode, so check us: every fact about the others links to its source. Read on 25 December 2026, in Orca
        1.4.322, T3 Code 0.1.17 and Veynode 0.2.0-beta.15.
      </p>

      <h2>Which one to take</h2>
      <div className="picks">
        {PICKS.map(([name, when]) => (
          <div key={name}>
            <h3>{name}</h3>
            <ul>
              {when.map((one) => (
                <li key={one}>{one}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <h2>Side by side</h2>
      <div className="scroll" tabIndex={0} role="region" aria-label="Comparison table">
        <table>
          <thead>
            <tr>
              <td style={{ background: "none" }} />
              {["Veynode", "Orca", "T3 Code"].map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([what, ours, ...theirs]) => (
              <tr key={what}>
                <th scope="row">{what}</th>
                <td className="yes" data-name="Veynode">
                  {cell(ours)}
                </td>
                {theirs.map((said, n) => (
                  <td key={n} data-name={["Orca", "T3 Code"][n]} className={said === NOT_FOUND ? "none" : undefined}>
                    {cell(said)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        "Not in its docs" means that we did not find it there, not that it cannot be done. We read documentation and
        source code. We did not measure the three against each other, so nothing here says which is faster or more
        stable.
      </p>

      <h2>What speaks against Veynode today</h2>
      <ul>
        <li>It is in beta and has been public for days, not months. Expect bugs, and changes from week to week.</li>
        <li>Few people use it yet, and there are no independent reviews.</li>
        <li>There is no app in the App Store or on Google Play, and no version for Macs with Intel.</li>
        <li>Windows is the newest of its systems, and the least tried.</li>
        <li>
          Its licence, AGPL-3.0, asks more of you than MIT if you change it and offer it to others over a network.
        </li>
      </ul>

      <h2>Something is wrong here?</h2>
      <p>
        All three change every week. If a cell is out of date or unfair, <a href={`${GITHUB}/issues`}>tell us</a>, also
        if you work on Orca or T3 Code, and we will correct it.
      </p>
      <p>
        To try Veynode, <a href="/install">install it step by step</a>, or read <a href={GITHUB}>its code</a> and{" "}
        <a href={NPM}>its package</a> first.
      </p>
    </main>
  );
}
