import { ZENLINK_REPO_URL } from "../layout";
import { GitHubIcon } from "../icons";

export function MarketingFooter() {
  return (
    <footer className="relative mt-4 overflow-hidden rounded-t-[3.5rem] bg-[#111110] text-[#f4f1ea] sm:rounded-t-[5rem]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(56% 62% at 50% 0%, rgba(14,116,144,0.5), transparent 68%)," +
            "radial-gradient(30% 40% at 88% 20%, rgba(125,232,248,0.16), transparent 70%)",
        }}
      />
      <div className="page-shell relative pt-20 sm:pt-24">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-[#7ddff0]">ZenLink</p>
            <p className="mt-6 max-w-[24ch] text-[clamp(2rem,3.6vw,2.9rem)] font-medium leading-[1.1] tracking-[-0.02em]">
              Your files keep moving. <span className="text-[#8fe8f5]">Even when the network doesn&apos;t.</span>
            </p>
            <a
              href={ZENLINK_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-[13.5px] text-[#f4f1ea]/80 transition-colors duration-300 hover:border-white/35 hover:text-white"
            >
              <GitHubIcon className="h-4 w-4" /> GitHub repository
            </a>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#f4f1ea]/40">Product</p>
              <div className="mt-4 grid gap-2.5 text-[14px] text-[#f4f1ea]/75">
                <a href="#product" className="transition-colors hover:text-white">The problem</a>
                <a href="#how-it-works" className="transition-colors hover:text-white">How it works</a>
                <a href="#under-the-hood" className="transition-colors hover:text-white">Benchmarks</a>
                <a href="#setup" className="transition-colors hover:text-white">Setup</a>
              </div>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#f4f1ea]/40">Labs</p>
              <div className="mt-4 grid gap-2.5 text-[14px] text-[#f4f1ea]/75">
                <a href="#/engineering" className="transition-colors hover:text-white">Workspace</a>
                <a href="#/engineering/benchmarks" className="transition-colors hover:text-white">Benchmark Lab</a>
                <a href="#/engineering/traces" className="transition-colors hover:text-white">Trace Explorer</a>
                <a href="#/engineering/protocol" className="transition-colors hover:text-white">Protocol Explorer</a>
              </div>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#f4f1ea]/40">Source</p>
              <div className="mt-4 grid gap-2.5 text-[14px] text-[#f4f1ea]/75">
                <a href={`${ZENLINK_REPO_URL}/blob/main/STARTUP.md`} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">Setup guide</a>
                <a href={`${ZENLINK_REPO_URL}/blob/main/docs/protocol-specification.md`} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">Protocol spec</a>
                <a href={`${ZENLINK_REPO_URL}/blob/main/docs/architecture.md`} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">Architecture</a>
                <a href={ZENLINK_REPO_URL} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">Everything on GitHub</a>
              </div>
            </div>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none select-none overflow-hidden pt-16"
        >
          <p className="whitespace-nowrap pb-2 text-center text-[clamp(4rem,16vw,13.5rem)] font-semibold leading-[0.9] tracking-[-0.05em] text-[#f4f1ea]/10">
            ZenLink
          </p>
        </div>
      </div>

      <div className="relative border-t border-white/10">
        <div className="page-shell flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-6 font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#f4f1ea]/45">
          <span>ZenLink · experimental local file transfer</span>
          <span>No accounts · no billing · nothing leaves your machine</span>
        </div>
      </div>
    </footer>
  );
}
