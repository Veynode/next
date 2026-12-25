import { createFileRoute } from "@tanstack/react-router";

import { Symbols } from "../parts/Symbols";
import { Across } from "../sections/Across";
import { Away } from "../sections/Away";
import { Belt } from "../sections/Belt";
import { Bench } from "../sections/Bench";
import { Computers } from "../sections/Computers";
import { End, Footer } from "../sections/End";
import { Further } from "../sections/Further";
import { Header } from "../sections/Header";
import { Hero } from "../sections/Hero";
import { Questions } from "../sections/Questions";
import { homeHead } from "../seo";

export const Route = createFileRoute("/")({ head: homeHead, component: Home });

/** Nothing here has a state, and React is not in the browser at all: see client.ts. */
function Home() {
  return (
    <>
      <Symbols />
      <div id="fly" aria-hidden="true" />
      <Header />
      <main>
        <Hero />
        <Bench />
        <Computers />
        <Across />
        <Away />
        <Belt />
        <Further />
        <Questions />
        <End />
      </main>
      <Footer />
    </>
  );
}
