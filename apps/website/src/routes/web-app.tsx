import { createFileRoute } from "@tanstack/react-router";

import { Symbols } from "../parts/Symbols";
import { topicHead } from "../seo";
import { Footer } from "../sections/End";
import { Header } from "../sections/Header";
import { Install } from "../sections/Install";
import { InstallGuide } from "../sections/InstallGuide";
import { Light } from "../sections/Light";

export const Route = createFileRoute("/web-app")({
  head: () =>
    topicHead({
      path: "/web-app",
      title: "Install Veynode on iPhone, Android, Mac and Windows",
      description:
        "Add Veynode to the Home Screen of an iPhone or Android phone, or to the Dock. It opens before the network answers, updates itself and sends notifications.",
      written: "2026-12-26",
      headline: "An app without the app store",
    }),
  component: Page,
});

function Page() {
  return (
    <>
      <Symbols />
      <Header />
      <main>
        <Install />
        <InstallGuide />
        <Light />
      </main>
      <Footer />
    </>
  );
}
