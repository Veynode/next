import { createFileRoute } from "@tanstack/react-router";

import { ORIGIN } from "../links";
import { Symbols } from "../parts/Symbols";
import { Footer } from "../sections/End";
import { Header } from "../sections/Header";
import { Privacy } from "../sections/Privacy";

const TITLE = "Privacy · Veynode";
const DESCRIPTION = "Veynode collects no usage data. What it sends, to whom, and what a gateway can and cannot see.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: `${ORIGIN}/privacy` },
      { property: "og:image", content: `${ORIGIN}/share-computer.png` },
    ],
    links: [{ rel: "canonical", href: `${ORIGIN}/privacy` }],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <Symbols />
      <Header />
      <Privacy />
      <Footer />
    </>
  );
}
