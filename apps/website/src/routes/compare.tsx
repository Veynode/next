import { createFileRoute } from "@tanstack/react-router";

import { ORIGIN } from "../links";
import { Symbols } from "../parts/Symbols";
import { Footer } from "../sections/End";
import { Header } from "../sections/Header";
import { Versus } from "../sections/Versus";

const TITLE = "Veynode vs Orca vs T3 Code · December 2026";
const DESCRIPTION =
  "Three open source apps for running coding agents, compared from their docs and code: usage data, encryption, self-hosting, phones, remote desktop, price, and when to take which.";
const URL = `${ORIGIN}/compare`;

const ABOUT = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: "Veynode, Orca and T3 Code compared",
  description: DESCRIPTION,
  url: URL,
  image: `${ORIGIN}/share-computer.png`,
  datePublished: "2026-12-25",
  dateModified: "2026-12-25",
  author: { "@type": "Organization", name: "Veynode", url: `${ORIGIN}/` },
};

export const Route = createFileRoute("/compare")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: URL },
      { property: "og:image", content: `${ORIGIN}/share-computer.png` },
    ],
    links: [{ rel: "canonical", href: URL }],
    scripts: [{ type: "application/ld+json", children: JSON.stringify(ABOUT) }],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <Symbols />
      <Header />
      <Versus />
      <Footer />
    </>
  );
}
