import { createFileRoute } from "@tanstack/react-router";

import { Symbols } from "../parts/Symbols";
import { topicHead } from "../seo";
import { Footer } from "../sections/End";
import { Header } from "../sections/Header";
import { LocalhostOnPhone } from "../sections/LocalhostOnPhone";

export const Route = createFileRoute("/localhost-on-phone")({
  head: () =>
    topicHead({
      path: "/localhost-on-phone",
      title: "How to open localhost on your phone: 5 ways",
      description:
        "Wi-Fi, Tailscale, Cloudflare Tunnel, ngrok or Veynode: the command for each, who can see your page, the limits, and what to do when Vite blocks the host.",
      headline: "Open localhost on your phone",
      written: "2026-12-26",
    }),
  component: Page,
});

function Page() {
  return (
    <>
      <Symbols />
      <Header />
      <LocalhostOnPhone />
      <Footer />
    </>
  );
}
