import { createFileRoute } from "@tanstack/react-router";

import { Symbols } from "../parts/Symbols";
import { topicHead } from "../seo";
import { Footer } from "../sections/End";
import { Header } from "../sections/Header";
import { Apps } from "../sections/Apps";

export const Route = createFileRoute("/mcp-apps")({
  head: () =>
    topicHead({
      path: "/mcp-apps",
      title: "MCP Apps on your computer and your phone · Veynode",
      description:
        "What MCP Apps are, six of them running in the page, and how to add one: 3D scenes, sheet music, shaders, iOS and Android simulators beside a chat with Claude Code or Codex.",
      headline: "Some answers need more than text",
    }),
  component: Page,
});

function Page() {
  return (
    <>
      <Symbols />
      <Header />
      <main>
        <Apps />
      </main>
      <Footer />
    </>
  );
}
