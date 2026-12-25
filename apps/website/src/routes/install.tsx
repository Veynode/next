import { createFileRoute } from "@tanstack/react-router";

import { Symbols } from "../parts/Symbols";
import { topicHead } from "../seo";
import { Footer } from "../sections/End";
import { Guide } from "../sections/Guide";
import { Header } from "../sections/Header";

export const Route = createFileRoute("/install")({
  head: () =>
    topicHead({
      path: "/install",
      title: "Install Veynode on Windows, Mac or Linux",
      description:
        "Three steps with pictures, also if you have never opened PowerShell or a terminal: open it, paste one line, start Veynode.",
      headline: "Install Veynode",
    }),
  component: Page,
});

function Page() {
  return (
    <>
      <Symbols />
      <Header />
      <Guide />
      <Footer />
    </>
  );
}
