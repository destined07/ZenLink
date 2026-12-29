# ZenLink — 36-second promo

1920×1080, 60 FPS, 2,160 frames. Built entirely in Remotion (React + TypeScript) with an original synthesized music bed. No stock footage, no AI video, no invented numbers.

Rendered deliverables live in `renders/`: `zenlink-promo.mp4` and one still per scene in `renders/stills/`.

## Commands

```bash
npm install
npm run studio        # live preview
npm run render        # renders/zenlink-promo.mp4
./render_stills.sh    # one review still per scene in renders/stills/
python3 music/make_music.py   # regenerate public/music.wav
```

## Scene map (music cuts align to the same seconds)

| # | Scene | Time | Frames | Ground | File |
|---|-------|------|--------|--------|------|
| 1 | Product intro, logo, wordmark, capability pills | 0.00–3.50 | 0–209 | dark | `IntroScene.tsx` |
| 2 | Value proposition, kinetic type | 3.50–6.50 | 210–389 | light | `ValueScene.tsx` |
| 3 | The problem: ordinary restart vs selective resend | 6.50–9.50 | 390–569 | dark | `ProblemScene.tsx` |
| 4 | Live workspace UI mockup with cursor | 9.50–13.50 | 570–809 | light | `WorkspaceScene.tsx` |
| 5 | Six mechanisms, radial constellation | 13.50–16.50 | 810–989 | light | `CardsScene.tsx` |
| 6 | Oversized type: SEND / LOSE / RECOVER / VERIFY | 16.50–19.50 | 990–1169 | dark | `TypoScene.tsx` |
| 7 | Workflow: send → chunk map → verified | 19.50–23.50 | 1170–1409 | light | `WorkflowScene.tsx` |
| 8 | Dark showcase: one dropped packet, SACK return | 23.50–26.50 | 1410–1589 | dark | `DarkShowcaseScene.tsx` |
| 9 | Ecosystem: three concentric layers | 26.50–29.50 | 1590–1769 | light | `EcosystemScene.tsx` |
| 10 | Differentiator: “Real numbers. Never a mock.” | 29.50–31.25 | 1770–1874 | cyan | `DifferentiatorScene.tsx` |
| 11 | Proof: benchmark snapshot, zero failures | 31.25–34.00 | 1875–2039 | dark | `ProofScene.tsx` |
| 12 | Logo reveal + closing tagline | 34.00–36.00 | 2040–2159 | dark | `OutroScene.tsx` |

## Structure

- `src/theme.ts` — brand tokens (cyan `#0e7490` / `#22d3ee`, paper `#fafaf9`, ink `#1a1a1a`, dark `#0a0e10`, cream `#f4f1ea`), easing, tween helpers.
- `src/fonts.ts` — loads Geist, Geist Mono and Playfair Display from `public/fonts` before first paint.
- `src/data.ts` — every fact/number in one place, copied from the repo and committed artifacts.
- `src/components/` — `Grain` (film grain + halftone), `Kinetic` (masked text, eyebrow, spring helper), `Stage` (light/dark stages, pills, inline SVG icons), `Cursor`, `Logo` (raw mark, light-safe logoTile, wordmark), `GlobalChrome` (timeline + progress rail).
- `src/scenes/` — one file per scene.
- `src/Root.tsx` — `<Audio>` + `TIMELINE` sequences + chrome.
- `music/make_music.py` — original numpy synth score: 120 BPM, Am–F–C–G, impacts and risers on scene cuts, sidechain ducking, 48 kHz stereo WAV.

## Facts used (all verifiable in the repo)

- Tagline: “Your files keep moving. Even when your network doesn't.”
- C++17 UDP transport engine; loopback-only FastAPI control plane; React + TypeScript UI.
- Mechanisms: selective ACK, RTT estimation, New Reno congestion control, resumable `.part` checkpoints, bounded chunk maps, SHA-256 verification, NDJSON telemetry.
- Sample transfer: `field-recordings-2026.bin`, 6.0 MiB, 5,568 packets sent/acked, 0 retransmissions, 2.4 s, RTT 1 ms, SHA-256 verified.
- Benchmark snapshot: 50.0 MiB payload, 3 runs, 15 rows / 15 verified, 0 reported failures, 64 KiB chunks, 1200 B MTU, seed 20261129, committed CSV SHA-256 `c7b38212ca10…92ff0f6`.
- Free, local-first, no accounts, no billing, no mock data.
