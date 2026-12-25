import { createFileRoute } from "@tanstack/react-router";

import { Symbols } from "../parts/Symbols";
import { topicHead } from "../seo";
import { Footer } from "../sections/End";
import { Header } from "../sections/Header";
import { SelfHosting } from "../sections/SelfHosting";

export const Route = createFileRoute("/self-hosting")({
  head: () =>
    topicHead({
      path: "/self-hosting",
      title: "Self-host Veynode: your own gateway for coding agents",
      description:
        "Run the gateway between your computers, your browser and your phone yourself, with one command: https, sign-ups, joining computers, and what a gateway can see.",
      headline: "Host all of it yourself, the relay too",
    }),
  component: Page,
});

function Page() {
  return (
    <>
      <Symbols />
      <div id="fly" aria-hidden="true" />
      <Header />
      <main>
        <SelfHosting />
      </main>
      <Footer />
    </>
  );
}
