import { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { unlockVoice } from "./voice";

export const SPRINT_SEQUENCE = {
  BEEPS: [3000, 4000, 5000],
  // Strzał po losowym "set hold" — przy stałym rytmie da się zgadnąć start.
  GUN_MIN: 6000,
  GUN_MAX: 7500,
};

export const randomGunTime = (rand = Math.random()) =>
  Math.round(SPRINT_SEQUENCE.GUN_MIN + rand * (SPRINT_SEQUENCE.GUN_MAX - SPRINT_SEQUENCE.GUN_MIN));

// Jeden współdzielony AudioContext — przeglądarki limitują liczbę kontekstów,
// a iOS gra dźwięk tylko z kontekstu odblokowanego gestem użytkownika.
let audioCtx: AudioContext | null = null;

const getAudioCtx = (): AudioContext | null => {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  return audioCtx;
};

/** Wołać z handlera kliknięcia/dotyku, żeby odblokować dźwięk (iOS/Safari). */
export const unlockAudio = () => {
  unlockVoice();
  const ctx = getAudioCtx();
  if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
};

const playImpactBeep = (isFinal: boolean) => {
  const ctx = getAudioCtx();
  if (!ctx) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t = ctx.currentTime;

  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(isFinal ? 600 : 300, t);

  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(1.0, t + 0.005);
  const decayTime = isFinal ? 0.8 : 0.3;
  gain.gain.exponentialRampToValueAtTime(0.0001, t + decayTime);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };

  osc.start(t);
  osc.stop(t + decayTime + 0.1);
};

export function process_sprint_landmarks(landmarks: NormalizedLandmark[][]) {
  const player = landmarks[0];
  const hipX = (player[23].x + player[24].x) / 2;
  const groundWristY = Math.max(player[15].y, player[16].y);
  const ankleY = (player[27].y + player[28].y) / 2;
  return { hipX, groundWristY, ankleY };
}

/** 3 s na ustawienie się, 3 piknięcia co sekundę, potem start po losowym czasie (6–7.5 s). Zwraca funkcję anulującą. */
export const sprintRoutine = (onGo: () => void): (() => void) => {
  const ids = SPRINT_SEQUENCE.BEEPS.map((delay) => setTimeout(() => playImpactBeep(false), delay));
  ids.push(
    setTimeout(() => {
      playImpactBeep(true);
      onGo();
    }, randomGunTime())
  );
  return () => ids.forEach(clearTimeout);
};
