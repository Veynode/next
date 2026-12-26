import { APP, GITHUB, NPM, ORIGIN, X, YOUTUBE } from "./links";
import { QUESTIONS } from "./sections/Questions";

const TITLE = "Veynode: run Claude Code and Codex on all your computers";
const DESCRIPTION =
  "Run Claude Code, Codex and other coding agents on your Mac, Windows and Linux computers, and work with all of them from any browser or your phone. Free and open source.";
/** Search engines take us for others with nearly the same name. */
const NOT_THEM =
  "The open-source app for coding agents at veynode.com. Not veynode.app, a hosting service for client websites, and not Veynod.";
/** Another name with another picture: who has shown the page before keeps the old one by its name. */
const PICTURE = `${ORIGIN}/share-computer.png`;
const PICTURE_ALT = "Veynode: one ADE for all your computers, with the app on a laptop and on a phone";

const ABOUT = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${ORIGIN}/#organization`,
      name: "Veynode",
      url: `${ORIGIN}/`,
      logo: `${ORIGIN}/icon-512.png`,
      description: DESCRIPTION,
      disambiguatingDescription: NOT_THEM,
      sameAs: [GITHUB, NPM, X, YOUTUBE],
    },
    {
      "@type": "WebSite",
      "@id": `${ORIGIN}/#website`,
      name: "Veynode",
      url: `${ORIGIN}/`,
      inLanguage: "en",
      publisher: { "@id": `${ORIGIN}/#organization` },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${ORIGIN}/#software`,
      name: "Veynode",
      description: DESCRIPTION,
      url: `${ORIGIN}/`,
      image: PICTURE,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "macOS, Windows, Linux",
      browserRequirements: "The interface runs in any current browser, also on phones",
      installUrl: `${ORIGIN}/install`,
      sameAs: APP,
      license: "https://www.gnu.org/licenses/agpl-3.0.html",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@id": `${ORIGIN}/#organization` },
    },
    {
      "@type": "FAQPage",
      "@id": `${ORIGIN}/#questions`,
      mainEntity: QUESTIONS.map(({ asks, answer }) => ({
        "@type": "Question",
        name: asks,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    },
  ],
};

/** What search engines and those who show a link read of the page. */
export const homeHead = () => ({
  meta: [
    { title: TITLE },
    { name: "description", content: DESCRIPTION },
    { name: "robots", content: "index, follow, max-image-preview:large, max-snippet:-1" },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "Veynode" },
    { property: "og:locale", content: "en_US" },
    { property: "og:url", content: `${ORIGIN}/` },
    { property: "og:title", content: TITLE },
    { property: "og:description", content: DESCRIPTION },
    { property: "og:image", content: PICTURE },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: PICTURE_ALT },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:site", content: "@veynode" },
    { name: "twitter:title", content: TITLE },
    { name: "twitter:description", content: DESCRIPTION },
    { name: "twitter:image", content: PICTURE },
    { name: "twitter:image:alt", content: PICTURE_ALT },
  ],
  links: [{ rel: "canonical", href: `${ORIGIN}/` }],
  scripts: [{ type: "application/ld+json", children: JSON.stringify(ABOUT) }],
});

type Topic = { path: string; title: string; description: string; headline: string; written?: string; changed?: string };

/** The same for a page about one thing. */
export const topicHead = ({ path, title, description, headline, written = "2026-12-25", changed = written }: Topic) => {
  const url = ORIGIN + path;
  const about = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline,
    description,
    url,
    image: PICTURE,
    datePublished: written,
    dateModified: changed,
    author: { "@type": "Organization", name: "Veynode", url: `${ORIGIN}/` },
  };
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { name: "robots", content: "index, follow, max-image-preview:large, max-snippet:-1" },
      { property: "og:type", content: "article" },
      { property: "og:site_name", content: "Veynode" },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:image", content: PICTURE },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@veynode" },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [{ type: "application/ld+json", children: JSON.stringify(about) }],
  };
};
