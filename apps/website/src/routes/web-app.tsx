import { createFileRoute } from "@tanstack/react-router";

import { Symbols } from "../parts/Symbols";
import { topicHead } from "../seo";
import { Footer } from "../sections/End";
import { Header } from "../sections/Header";
import { Install } from "../sections/Install";
import { Light } from "../sections/Light";

export const Route = createFileRoute("/web-app")({
  head: () =>
    topicHead({
      path: "/web-app",
      title: "Veynode as a web app: no app store, 87 MB in the background",
      description:
        "Add Veynode to the Home Screen of an iPhone or Android phone, or to the Dock. It opens before the network answers, updates itself and sends notifications.",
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
        <Light />
      </main>
      <Footer />
    </>
  );
}
