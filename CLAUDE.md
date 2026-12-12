# CLAUDE.md — FirstStep (Stance Coach)

Web app for American football D-linemen and sprinters: pose estimation in the browser (MediaPipe), auto-start on stance, reaction time, slow-mo replay, stance check. Everything runs client-side; no backend.

## Workflow (important)
- **Work on `dev`.** Commit there freely; pushes to `dev` run CI and get a Vercel preview.
- **`master` = production.** Vercel builds and deploys every push/merge to `master`. Only ship *bigger versions*: open a PR `dev` → `master`, wait for green CI, then merge. Never push directly to `master`.
- The owner (Michał) writes in Polish — reply in Polish. Code comments may be Polish or English; UI text is English.
- Roadmap: `ROADMAP.md`. Update it when finishing or adding items.

## Commands
```bash
npm ci
npm run dev        # http://localhost:3000 (camera needs localhost or https)
npm run lint       # eslint (next core-web-vitals + ts); must be clean
npx tsc --noEmit   # type check
npx jest           # unit tests (jsdom)
npm run build
```
CI (`.github/workflows/ci.yml`) runs lint → tsc → jest → build on PRs to `master` and pushes to `master`/`dev`.

## Architecture (`app/drill/`)
- `page.tsx` — camera + MediaPipe loop. Keeps two refs: `landmarksRef` (raw, used after GO for reaction/get-off — no filter lag) and `smoothLandmarksRef` (One Euro filter, `oneEuro.ts`; used for stance, SET entry, offside, drawing). Detection runs **only on new video frames** (`video.currentTime` check), directly on the `<video>`; the canvas draws only the skeleton; mirroring is CSS (`-scale-x-100`). Landmarks are *not* mirrored.
- `DrillController.tsx` — drill state machine `IDLE → SET → GO → IDLE` in a single RAF loop. Phase lives in a ref (`phaseRef`) + state for rendering. Handles auto-start (wrist near ankle height), false start/offside (hip moves in SET after 400 ms settle), reaction (hip moves > `treshold` after GO; sprint < 100 ms = false start), get-off (first move → hips travel ½ torso, `torsoLengthX`), get-off angle for D-line (`getOffAngle`, good ≤ 25°), GO timeout, re-arm only after athlete stands up. Emits `onStance`, `onPhaseChange`, `onResult`.
- `DRILL_STRATEGIES` — mode → routine. Routines (`footballRoutine`, `sprintRoutine`) **return a cancel function**; always cancel on stop/mode change/false start.
- `footballDrillUtils.ts` — visual snap after random delay; optional **hard count** (`planHardCount`, voice via `voice.ts`).
- `sprintDrillUtils.ts` — 3 beeps + gun after random hold (6–7.5 s) via one shared `AudioContext`; `unlockAudio()` must be called from a user gesture (iOS).
- `blockReads.ts` — D-line "block reads" drill (`dlineDrill: "READS"`): on the snap `pickBlock()` → DOWN/REACH/BASE shown big on video; `footMotion`/`classifyStep` find first foot (inside/outside relative to `ballSide`) and direction; `judgeRead` vs `EXPECTED_STEP`. **Front camera** (athlete faces the phone); athlete's left is derived from his hips, so mirroring doesn't matter.
- `cameraView.ts` — `classifyView` (shoulder width / torso: ≥0.6 front, ≤0.35 side, between = unsure) + `StableView` (switch after 8 equal readings). With `drillAuto` (default on) DrillController sets `dlineDrill` in IDLE: side → SNAP (get-off), front → READS. D-line vs sprint is always manual (owner's choice).
- `handStrike.ts` — `HandStrikeTracker`: after the snap tracks wrists relative to own shoulders (torso units, facing-normalized). Strike = elbow ≥150° and wrist ≥0.4 torso in front; height measured at max extension (contact). Helicopter = wind-up (wrist goes back) or loop (wrist goes above start and contact). Rep result waits for it (`pendingResult`) up to 900 ms after first move. Config `handCheck` (D-line get-off, side camera). Owner tends to strike high → keep feedback gentle (`slightlyHigh` is a quiet note; `HANDS HIGH` badge only if ≥2 of last 5).
- `stanceCheck.ts` — pure `evaluateStance(landmarks, mode, aspect)`; side-on camera; distances relative to torso length; thresholds in `STANCE_RULES`.
- `settings.ts` — config cached **in memory**; localStorage read once, written only in `updateConfig`. Never call localStorage in hot loops. React reads via `useConfig()` (useSyncExternalStore). Add new fields to `Config`, `DEFAULT_CONFIG` and `sanitize()`.
- `history.ts` — rep history store (localStorage `drillHistory`, max 500, written only on rep end) + CSV export.
- MediaPipe assets: `scripts/prepare-mediapipe.mjs` (runs on `predev`/`prebuild`) copies wasm from `node_modules` to `public/mediapipe/` and downloads the model; `page.tsx` falls back to CDN. `public/mediapipe/` is gitignored.
- UI: `SettingsComponent`, `HelpComponent` (fixed panels, Esc/click-outside close), `StanceCheckComponent` (overlay), `SessionStatsComponent`, `DisplayVideoComponent`.

## Debugging
- `/drill?debug=1` shows a button that downloads a pose sample JSON (landmarks + stance result) — use these to tune `STANCE_RULES` and add regression tests.

## Git
- Commits are authored as the owner: `git config user.name "kopcz"`, `user.email "kopczewski.michal101@gmail.com"` (keep the Co-Authored-By trailer). PRs go through the owner's GitHub account.

## Rules of thumb
- Performance first: nothing allocating or doing IO per frame; no React state updates per frame (throttle, e.g. stance eval every 150 ms).
- Don't read refs during render (eslint `react-hooks` will fail CI).
- MediaPipe wasm version in `page.tsx` (`MEDIAPIPE_VERSION`) must match `package-lock.json`.
- MediaPipe landmark indices: 0 nose, 11/12 shoulders, 13/14 elbows, 15/16 wrists, 23/24 hips, 25/26 knees, 27/28 ankles (L/R).
- Every new logic module gets a `*.test.ts`. Tests mock `./settings` / routines; `any` allowed only in tests.
- Test on a real phone before shipping camera/audio changes (iOS Safari: audio/voice unlock, MediaRecorder mime).
