import { createFileRoute } from "@tanstack/react-router";

import { ORIGIN } from "../links";
import { Symbols } from "../parts/Symbols";
import { Footer } from "../sections/End";
import { Guide } from "../sections/Guide";
import { Header } from "../sections/Header";

const TITLE = "Install Veynode on Windows, Mac or Linux";
const DESCRIPTION =
  "Three steps with pictures, also if you have never opened PowerShell or a terminal: open it, paste one line, start Veynode.";

export const Route = createFileRoute("/install")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: `${ORIGIN}/install` },
      { property: "og:image", content: `${ORIGIN}/share-ade.png` },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@veynode" },
    ],
    links: [{ rel: "canonical", href: `${ORIGIN}/install` }],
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
