import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { BenchmarkSnapshot } from "../lib/types";
import { PublicHeader } from "../components/layout";
import { HeroSection } from "../components/marketing/HeroSection";
import { Reveal } from "../components/marketing/Reveal";
import {
  BenchSection,
  CtaBand,
  FeaturesAccordion,
  ProblemSection,
  ProductTour,
  SetupSection,
} from "../components/marketing/LandingSections";
import { MarketingFooter } from "../components/marketing/MarketingFooter";
import { FlowDiagram } from "../components/marketing/FlowDiagram";

export function LandingPage() {
  const [snapshot, setSnapshot] = useState<BenchmarkSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    api
      .benchmarkData()
      .then((data) => {
        if (active) setSnapshot(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-canvas"
      >
        Skip to main content
      </a>
      <PublicHeader />

      <main id="main">
        <HeroSection snapshot={snapshot} />

        <ProblemSection />

        <section id="how-it-works" className="relative">
          <div className="page-shell pb-4 pt-20 sm:pt-28">
            <Reveal className="max-w-3xl">
              <p className="eyebrow">How it works</p>
              <h2 className="headline mt-5 text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.08]">
                Watch a bad connection <span className="text-accent">get handled.</span>
              </h2>
              <p className="lede mt-6 max-w-[56ch]">
                Follow a 40 MB file from disk to verified copy. One packet goes missing on the
                wire; the sender only hears about the gap, and only the gap goes again.
              </p>
            </Reveal>
            <Reveal delay={100} className="mt-12 sm:mt-16">
              <FlowDiagram />
            </Reveal>
          </div>
        </section>

        <ProductTour />

        <FeaturesAccordion />

        <div id="under-the-hood">
          <BenchSection snapshot={snapshot} />
        </div>

        <SetupSection />

        <CtaBand />
      </main>

      <MarketingFooter />
    </div>
  );
}
