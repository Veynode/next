import { createFileRoute } from "@tanstack/react-router";

import { Symbols } from "../parts/Symbols";
import { topicHead } from "../seo";
import { Footer } from "../sections/End";
import { Header } from "../sections/Header";
import { RemoteDesktop } from "../sections/RemoteDesktop";

export const Route = createFileRoute("/remote-desktop")({
  head: () =>
    topicHead({
      path: "/remote-desktop",
      title: "Control your Mac and Claude Code from your phone · Veynode",
      description:
        "Use the whole desktop of your Mac, Windows or Linux computer from a phone's browser, beside Claude Code and Codex. Free and open source. How to set it up, and its limits.",
      headline: "Your computer's screen, on your phone",
      changed: "2026-12-27",
    }),
  component: Page,
});

function Page() {
  return (
    <>
      <Symbols />
      <Header />
      <RemoteDesktop />
      <Footer />
    </>
  );
}
