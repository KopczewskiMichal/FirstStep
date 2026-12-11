# FirstStep
### AI-powered esplosive start analysis for athletes.
Try in browser: https://stance-app-ten.vercel.app/

## Overview
An innovative computer vision tool designed for american football (D-Line) and sprint athletes. The website utilises real-time pose estimation to analyze stance, measure reaction time and provide slow motion record.

By leveraging smartphone cameras instead of expensive sensors, it brings elite-level analytics out of the lab and onto the field."

## Key Features
- Auto-Start Intelligence: The app intelligently detects when you've settled into your stance and automatically triggers the recording, letting you focus entirely on the rep.

- Sport-Specific Cues: Train like you play.

  - Sprint Mode: Starts on an audio command (simulating the starter's pistol).

  - American Football Mode: Starts on a visual signal (simulating the ball snap).

- Instant Slow-Motion Replay: Review every rep immediately. The app automatically displays a slow-motion playback, allowing you to analyze your biomechanics and first-step explosiveness.

- Stance Check: Live grade of your stance, frozen at the moment you get set. Side-on camera, full body in frame.

  - D-Line: hand down, flat back (hips level with shoulders), knee bend, hand under shoulder, head up.

  - Sprint: both hands down, hips slightly above shoulders, front knee ~90°, rear knee ~120–135°, shoulders over hands, arms straight.

  - Thresholds live in `app/drill/stanceCheck.ts` (`STANCE_RULES`).

- Privacy First: All analysis happens locally on your device. No video or motion data is ever sent to a server. It’s fast, secure, and works offline.
## Tech Stack
- Frontend: React, Next.js, Tailwind CSS

- AI/ML: MediaPipe Tasks Vision (Pose Landmarker)

- Testing: Jest, React Testing Library

- Deployment: Vercel