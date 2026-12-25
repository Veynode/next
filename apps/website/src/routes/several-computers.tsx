import { createFileRoute } from "@tanstack/react-router";

import { Symbols } from "../parts/Symbols";
import { topicHead } from "../seo";
import { Footer } from "../sections/End";
import { Header } from "../sections/Header";
import { Several } from "../sections/Several";

export const Route = createFileRoute("/several-computers")({
  head: () =>
    topicHead({
      path: "/several-computers",
      title: "Run Claude Code and Codex on several computers",
      description:
        "One list for the coding agents on your Mac, Windows and Linux computers. Four ways compared, with sources: Veynode, Claude Desktop over SSH, the ChatGPT app, tmux.",
      headline: "Coding agents on several computers, in one place",
      written: "2026-12-26",
    }),
  component: Page,
});

function Page() {
  return (
    <>
      <Symbols />
      <Header />
      <Several />
      <Footer />
    </>
  );
}
