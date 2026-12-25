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
      title: "Remote desktop from your phone or browser · Veynode",
      description:
        "See and use the whole screen of your Mac, Windows or Linux computer from a phone, with a trackpad under it. Free, beside your coding agents. How to set it up, and its limits.",
      headline: "Your computer's screen, on your phone",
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
