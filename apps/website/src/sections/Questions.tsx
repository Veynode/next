/** Also in the document's data for search engines: see seo.ts. */
export const QUESTIONS = [
  {
    asks: "What does it cost?",
    answer:
      "Veynode is free and open source, under the AGPL-3.0 licence. You pay for your agents as before, with the plans and accounts you already have.",
  },
  {
    asks: "Does it work on iPhone and Android?",
    answer:
      "Yes, in the browser, with nothing from an app store. You chat with your agents, open their web pages and terminals, and use the whole desktop of your computers. Added to the Home Screen, it also tells you when an agent waits for you or is done. The agents themselves run on your computers, not on the phone.",
  },
  {
    asks: "Which agents can I use?",
    answer:
      "Claude Code, Codex, OpenCode and Antigravity, with their own sign-in, and more from the public registry of agents that speak ACP.",
  },
  {
    asks: "Does it run on Windows?",
    answer:
      "Yes, on Windows 11, with a processor from Intel, AMD or ARM. It is the newest of the three systems. The others are macOS 13 or later with Apple silicon, and Linux. veynode.com/install shows each step, also if you have never used PowerShell.",
  },
  {
    asks: "What does Veynode learn about me?",
    answer:
      "Nothing about how you use it: the program has no analytics and no crash reports. With an account we see your email address and which devices connect, but never your chats or your code. All of it is at veynode.com/privacy.",
  },
  {
    asks: "Do I need an account?",
    answer:
      "Not on one computer. To reach it from elsewhere, or to connect several, you make one at veynode.com or on a gateway of your own.",
  },
  {
    asks: "Is this the same as veynode.app?",
    answer:
      "No. Veynode, at veynode.com, is the open-source app for the coding agents on your own computers. veynode.app hosts websites for clients, and Veynod is another product again. We have nothing to do with either.",
  },
];

export function Questions() {
  return (
    <section className="wrap" id="questions">
      <div className="two" style={{ alignItems: "start" }}>
        <h2>Before you install</h2>
        <div>
          {QUESTIONS.map(({ asks, answer }, n) => (
            <details key={asks} open={n === 0}>
              <summary>{asks}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
