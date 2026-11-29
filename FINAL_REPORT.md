# ZenLink final integration report

This report records what was implemented, what was verified in the final pass,
and what remains partial or unverified. It intentionally makes no performance or
coverage claim that is not backed by an artifact or command output.

> **Current state update.** The `/app/*` transfer pages described below belonged
> to the original integration pass and have since been replaced by the live
> transfer workspace under `/#/engineering`. Public navigation now leads with
> **Engineering Lab**, and the product site includes two scroll-driven canvas
> effects. References to the older app routes are historical; see
> [README.md](README.md) for the current product structure. The published source
> is <https://github.com/destined07/ZenLink>, with local setup instructions in
> [STARTUP.md](STARTUP.md) and the hosted demo at
> <https://zenlink-28go.onrender.com>.

## Product identity and structure

ZenLink is presented as a file-transfer product with the tagline
**“Your files keep moving. Even when your network doesn't.”**

- The default route `http://127.0.0.1:8000/` is the public product website with
  hero, problem, how-it-works, features, product preview, technology,
  engineering transparency, final CTA, and footer. Public navigation contains
  the logo, Product, How It Works, Technology, Documentation, Get ZenLink, and
  the primary **Open ZenLink** action.
- `/#/app` is the primary transfer application with Home, Send Files, Receive
  Files, Transfers, and Settings. Engineering is a secondary entry in the app
  shell, not the landing experience.
- `/#/engineering` contains Benchmarks, Traces, and Protocol Explorer for people
  who want implementation detail.
- The served document title/description and fonts were updated to match the
  product: Host Grotesk display, Instrument Sans body, JetBrains Mono data/code.

The product preview is explicitly labelled as an interface preview with no live
data. No view contains simulated transfer telemetry, fabricated activity,
testimonials, authors, dates, engagement statistics, or invented performance
claims.

## Scope and status

### Completed

1. **C++ transport engine preserved.** The protocol, UDP sender/receiver, TCP
   baseline binaries, resume sidecar, trace writer, and CLI remain C++17. No
   transport behavior was reimplemented in Python or JavaScript. The `--json`
   final key sets for sender and receiver are unchanged. The TCP receiver gained
   an optional `--bind ADDRESS` (default `0.0.0.0`) so API jobs and benchmarks can
   force `127.0.0.1`.
2. **Live NDJSON telemetry and cooperative cancellation.** `--progress-ndjson`
   and `--stats-interval-ms` emit flushed `listening`, `progress`, `chunkmap`,
   and `result` events; `--json` compatibility is preserved. SIGINT/SIGTERM are
   checked in handshake, transfer, and FIN paths and leave resume state usable.
3. **FastAPI control plane extended.** Process/transfer/benchmark managers,
   REST, SSE, uploads/downloads, real bound-port discovery, SHA-256 verification,
   per-launch tokens, Host/Origin validation, and path confinement remain in
   place. A separate persistent receiver manager now supports Receive Files.
   Staging symlinks are removed when jobs finalize, `/api/config` reports the real
   bind address, and unexpected receiver exits are classified as failures rather
   than clean stops.
4. **Transfer app workflows.** Send Files performs a real upload, starts a
   managed loopback or remote sender job, streams real SSE events, cancels, and
   downloads only after a verified API result is loaded. Remote sends explicitly
   say that verification is unavailable and offer no local download. Receive
   Files starts/stops a real local receiver, streams its events, and downloads
   completed files while excluding `.part`/`.part.meta` artifacts. Transfers
   shows process-local job history with real verification state and event replay.
   Settings reads live `/api/config` values. Dynamic status and progress changes
   are exposed through live regions and progress text; mobile navigation closes
   after route changes.
5. **Truthful transfer states.** Managed loopback sends report SHA-256 verified
   only on a digest match; a cancelled managed job reports `unavailable` because
   no integrity result was produced. Remote destination sends are sender-only
   with `verification: "unavailable"` in every terminal state, including failure
   and cancellation, and the UI never offers a local download for them. The
   standalone receiver binds only `127.0.0.1`, and the UI says so rather than
   implying cross-device receiving. Resume claims are scoped to the CLI; the app
   starts fresh jobs.
6. **Engineering workspace preserved as a secondary tool.** Benchmarks shows
   the fixed comparison configuration, committed CSV metadata/source hash, and
   real failures/timeouts. Traces reads real NDJSON files. Protocol Explorer is
   derived from protocol data and is labelled as a reference model, not packet
   capture.
7. **Accessibility and responsive layout.** Semantic headings, labelled
   controls, visible focus, keyboard-reachable navigation, status roles,
   reduced-motion support, contrast-checked tokens, and 1280 px / 390 px
   layouts were checked in Chrome.
8. **Preservation.** Baseline/Milestone commits, all pre-existing untracked
   artifacts, the static `frontend/` dashboard, and generated benchmark data
   were left intact. Protected hashes are listed below.
9. **Independent audit remediation.** Three read-only audits were performed
   after implementation. Their findings were fixed: loopback binding for managed
   and benchmark TCP/UDP receivers, staging-link cleanup, real config bind
   reporting, correct receiver exit classification and early-cancel handling,
   terminal status announcements, CLI-only resume wording, Settings bind wording
   that follows live config, and `unavailable` verification for cancelled jobs.
   All fixes are covered by the final verification below.

### Partial

- **Remote transfer verification.** The receiver file is outside the API
  runtime, so remote sends report sender stats and `verification:
  "unavailable"`; they never claim a digest match.
- **File history lifetime.** Transfer and receiver history is in memory for the
  current API process. Restarting the API clears it by design; no persistence
  layer was added.
- **Standalone receiver scope.** Receive Files binds only to loopback. It
  accepts local processes sending to its port; cross-device receiving is not
  enabled.
- **API cancellation grace path.** SIGTERM is cooperative; after 5 seconds the
  manager escalates to SIGKILL. The forced path cannot flush C++ traces or
  checkpoints and is reported as a limitation rather than a clean stop.
- **Benchmark data presentation.** The committed CSV is a 10 MiB diagnostic
  snapshot, while the fixed comparison command is 50 MiB with 3 runs and 120 s
  timeouts. Both are shown with their own metadata; neither is relabeled.
- **Bundle size.** The Vite build succeeds with a warning that the main chunk is
  over 500 kB. This is a build warning, not a correctness failure; code splitting
  was not added.
- **Trace event cap.** The writer bound (200,000 events) and periodic flush
  (256 events) are implemented and the bounded range helpers are unit-tested, but
  a full 200,000-event file was not generated during the final pass.

### Unverified

- Full `python3 scripts/benchmark.py` default matrix was not rerun after the UI
  work. The fixed command and configuration are unchanged; only a bounded API
  benchmark smoke job was exercised.
- Cross-device receiving, non-loopback/multi-host deployment, Windows, and
  exhaustive screen-reader or Lighthouse audits were not performed.
- Concurrent-limit behavior is implemented but was not load-tested beyond the
  integration suite.
- No causal performance attribution is made for the previously observed
  86.4 → 40.5 Mbit/s delay20 change. Evidence reviewed shows the same packet
  counts, zero retransmissions/loss/timeouts, unchanged RTT/cwnd, and high
  cross-scenario variance.

## Stage commits

| Stage | Commit | Subject |
| --- | --- | --- |
| 1 | `642280d` | Add live NDJSON telemetry and graceful CLI cancellation |
| 2 | `d4a22b9` | Add local FastAPI control plane with live transfer APIs |
| 3 | `7f504cc` | Add React frontend foundation and overview lab |
| 4 | `853a71c` | Add live transfer lab with progress telemetry |
| 5 | `1be6b85` | Add benchmark lab with committed and live results |
| 6 | `7fe5e21` | Add trace explorer lab |
| 7 | `f1c9a7e` | Add protocol lab and browser verification |
| 8 | `d361a34` | Document integrated startup and final verification |
| 9 | `4a2c6c0` | Refine UI typography and visual hierarchy |
| 10 | `1c8bdc7` | Add receiver lifecycle and product transfer contracts |
| 11 | `afebe60` | Add public website and transfer app workflows |
| 12 | `acf85ba` | Document product transformation and verification |
| 13 | `abb1193` | Harden product transfer boundaries and truthfulness |
| 14 | `f2fd361` | Bind benchmark receivers to loopback |
| 15 | `41e99aa` | Close remaining product truthfulness and accessibility gaps |
| 16 | `680e3b8` | Report cancelled transfers as unverified |

Documentation was refreshed again after these commits. No documentation-only
commit hash is listed because a commit cannot contain its own hash.

Milestone markers remain unchanged: `phase0-baseline` = `21d78d6`;
Milestone 1 = `d305561`. No reset, clean, force-push, or history rewrite was
used.

## Final verification evidence

All commands were run from the repository root unless noted.

### C++ build and tests

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=RelWithDebInfo -DZENLINK_BUILD_TESTS=ON
cmake --build build -j4
ctest --test-dir build --output-on-failure
```

Result: `100% tests passed out of 2`. The `zenlink_tests` and `zenlink_cli`
suites passed; the CLI suite covers empty/large transfers, resume, checksum
verification, NDJSON events, `--json` compatibility, strict numeric parsing, and
SIGINT/SIGTERM cancellation. This run was repeated after the TCP receiver's
`--bind` option was added.

### Sanitizers

```sh
cmake -S . -B build-asan -DCMAKE_BUILD_TYPE=Debug \
  -DZENLINK_SANITIZE=ON -DZENLINK_BUILD_TESTS=ON
cmake --build build-asan -j4
ASAN_OPTIONS=detect_leaks=0 UBSAN_OPTIONS=print_stacktrace=1 \
  ctest --test-dir build-asan --output-on-failure
```

Result: `100% tests passed out of 2`. Address and undefined-behavior checks were
active; LeakSanitizer is unavailable on macOS and was explicitly disabled.

### API integration / E2E

```sh
.venv/bin/python -m pytest api/tests -q
```

Result: `8 passed`, with one non-blocking Starlette deprecation warning about
the legacy `httpx` TestClient. The tests exercised:

- local Host/Origin rejection, token enforcement, traversal and symlink refusal;
- config defaults and invalid managed/remote option combinations;
- real ZenLink upload → transfer → SSE → verified download → trace listing/read
  and staging-symlink cleanup;
- real TCP transfer with a loopback-bound managed receiver, plus API-driven
  cancellation with an ended timestamp and unavailable verification;
- real standalone receiver → remote sender → verified receiver completion →
  completed-file download, with no sender-only download;
- a cancelled remote job that stays `verification: "unavailable"`;
- receiver stop with terminal state and a 404 on a repeated stop;
- a bounded live benchmark job writing only under `api/runtime/benchmarks/`.

### Frontend build and browser

```sh
cd web
npm run typecheck
npm run build
node scripts/verify_browser.mjs
```

Result: typecheck and build passed; browser verification passed using installed
Google Chrome. Because an unrelated `python -m http.server` process was already
listening on port 8000, the final browser run used
`ZENLINK_WEB_URL=http://127.0.0.1:8001`; the documented startup command still
uses port 8000. The browser pass checked the public tagline/nav, explicit
non-live preview labeling, token injection, all app and engineering routes,
Host Grotesk/Instrument Sans/JetBrains Mono application, accessible button names,
a real file transfer with SHA-256 verification and download, a real remote
sender-only transfer with unavailable verification and no local download, real
receiver start/stop, real transfer history, fixed benchmark timeout/config text
and committed snapshot hash, protocol data interaction, reduced motion, and
desktop and mobile layouts with no horizontal overflow. Screenshots were written
to `/private/var/folders/r_/jj7fykx10sb7cr28tm87_b7h0000gn/T/zenlink-screenshots`.

Measured text contrast ratios from the earlier design pass remain in effect:

| Pair | Ratio | WCAG 2 AA |
| --- | ---: | --- |
| `#141314` on `#fcfcfd` | 18.08:1 | pass |
| `#4b4a4d` on `#fcfcfd` | 8.58:1 | pass |
| `#2563eb` on `#ffffff` | 5.17:1 | pass |
| `#ffffff` on `#2563eb` | 5.17:1 | pass |
| `#ffffff` on `#141314` | 18.53:1 | pass |
| error/warning text tokens | 7.30–8.52:1 | pass |

## Protected artifact hashes

Verified again after all implementation work:

| File | SHA-256 |
| --- | --- |
| `BACKEND_REPORT.md` | `5637d2058dd4013ed27149efd31824ec389652fee27bec90df5a3b0b835c9521` |
| `results/phase0_baseline.csv` | `a0bcb12b5ad20875a947ae9399863b8f7864c410af0761a12ca3934caf348a02` |
| `results/phase0_baseline.log` | `979615965a8331ff573e800f7c3c2f6a050092547c937c9d25ee61785c7023b2` |
| `results/phase0_baseline_config.json` | `e50f95ba1a3af30b62424c7852dd78d6f103115cfcec6e7472831989ea6320fb` |
| `results/phase1_milestone1.csv` | `b301b75e27498c4bf9b1c2797d4e6803e3bf6cbb23c8908df902108eb3690b1a` |
| `results/phase1_milestone1.log` | `25915b0395799a42c0b346360e7e7719d3f2370e4b9c98509b5f2c419a3748b9` |
| `results/phase1_milestone1_config.json` | `8f4eb84ceb994ef67550d87449b5bbcf100207d83c5ae9a0d86bf6cb5152d3a3` |
| `results/benchmark.csv` | `c7b38212ca10305bed15667dc629b395544c723c7a86ace251440e36c92ff0f6` |

## Known limitations

- No encryption or authentication; local trusted environment only.
- The `/api/config` response includes the token only to an already authorized
  caller so the locally served page can use the API; no additional token-echo
  surfaces were added.
- `/api/config` reports `ZENLINK_HOST` from the supported launcher, not an
  arbitrary `--host` passed directly to `uvicorn`. The documented launcher
  rejects non-loopback values.
- The standalone TCP receiver CLI defaults to `0.0.0.0`; the API and benchmark
  script always pass `--bind 127.0.0.1`.
- Teaching-grade congestion control; not a production-tuned transport.
- POSIX/macOS orientation; Windows is not implemented or tested.
- Connected-socket peer filtering affects BUSY detection from a different source
  on some platforms.
- macOS lacks unprivileged TCP packet impairment; those rows are skipped, not
  zeroed.
- SIGKILL cannot flush traces or resume checkpoints.
- Mixed-scenario timeouts are real measurement outcomes and remain visible.
- Benchmark results are environment-sensitive; interpret them only with their
  recorded size, runs, timeout, chunk size, MTU, seed, scenarios, and protocols.
