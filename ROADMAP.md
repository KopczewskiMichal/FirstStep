# Roadmap

Status: ✅ done · 🚧 in progress · ⏭ next · 💡 idea

## v0.9–v0.10 ✅ (shipped 2026-12-11)
- ✅ Performance: settings cache, detection only on new frames, CSS mirroring, wasm version match
- ✅ Bugs: snap delay range, cancellable routines, GO timeout, re-arm, Safari MediaRecorder, shared AudioContext
- ✅ New top bar + settings/help panels
- ✅ Stance check (D-line / sprint)
- ✅ False start / offside detection
- ✅ Snap flash, session stats, screen wake lock
- ✅ CI: lint, tsc, jest, build

## v0.11 — Hard count & foundations
- ✅ Hard count for D-line: random 0–3 fake "HUT!" calls by voice, visual snap is the only live signal
- ✅ CLAUDE.md + this roadmap
- ✅ Self-hosted MediaPipe (wasm from `node_modules`, model downloaded at build) — faster first load, no CDN dependency, real offline
- ✅ Persist rep history across sessions (localStorage) + CSV export

## v0.12 — Better measurement
- ✅ Split metrics: **reaction** (signal → first hip movement) and **get-off** (time to travel e.g. 0.3 torso lengths) — "first step quickness"
- ✅ Get-off angle check (D-line): first step low and forward, hips not popping up
- ✅ Landmark smoothing (One Euro filter) for stance/SET/offside; raw landmarks for reaction timing
- ✅ Stance snapshot saved with each rep (stance score next to reaction time)
- 🚧 Tune `STANCE_RULES` on real footage — ✅ `?debug=1` pose sample download; ⏭ owner records samples, then tune

## v0.13 — Training modes
- ✅ Block reads (D-line): DOWN / REACH / BASE on the snap, checks first-step foot + direction (front camera, `blockReads.ts`)
- ✅ Block call colors (DOWN blue, REACH red, BASE yellow) full-screen
- ✅ Hand strike check (D-line get-off, run fits): airplane vs helicopter (wind-up / loop), strike height vs shoulders, strike timing; gentle nagging (HANDS HIGH only when ≥2 of last 5)
- ✅ Auto drill (D-line): side camera → get-off, front camera → block reads (`cameraView.ts`, stable over ~1.2 s, only between reps); D-line/sprint stays manual
- ⏭ Tune `HAND_RULES` on owner's reps (he strikes high)
- 💡 Hand width check in front camera (block reads): hands inside, not outside the shoulders
- ⏭ Tune `EXPECTED_STEP` / `READ_RULES` with the owner (team technique) and real reps
- 💡 Mixed snap: random visual *or* voice snap (for indoor practice without looking at the phone)
- 💡 Hard count presets (count style: "Down, Set, Hut", "Blue 42, Set, Hut")
- ✅ Sprint: reaction < 100 ms = false start (World Athletics rule)
- ✅ Sprint: random hold time before the gun (6–7.5 s)
- 💡 Rep goals / sets (e.g. 5×3) with rest timer

## v1.0 — Polish
- 💡 PWA: installable, offline after first load
- 💡 Playwright E2E in CI with Chrome fake camera (y4m clip of a stance)
- 💡 Side-by-side replay compare (best rep vs last rep)
- 💡 Polish UI language toggle
