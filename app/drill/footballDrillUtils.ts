import { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { getConfig } from "./settings";
import { shout, stopVoice } from "./voice";

export function process_football_landmarks(landmarks: NormalizedLandmark[][]) {
  const player = landmarks[0];
  const centerOnLeft = player[23].z > player[24].z;
  const hipX = centerOnLeft ? player[23].x : player[24].x;
  const groundWristY = centerOnLeft ? player[15].y : player[16].y;
  const ankleY = player[28].y;
  return { hipX, groundWristY, ankleY };
}

/** Losowe opóźnienie snapu z przedziału [min, max]. */
export const randomSnapDelay = ([min, max]: [number, number], rand = Math.random()) =>
  min + rand * (max - min);

export const HARD_COUNT = {
  SET_CALL_MS: 700, // "SET!" po zejściu do pozycji
  FIRST_FAKE_MS: 1300, // najwcześniejsze fałszywe HUT
  MIN_GAP_MS: 450, // odstęp między okrzykami
  SNAP_GUARD_MS: 350, // ostatni fake najpóźniej tyle przed snapem
  MAX_FAKES: 3,
};

/**
 * Plan hard countu: czasy fałszywych "HUT!" przed snapem.
 * Czasem 0 fake'ów — żeby zawodnik nie uczył się rytmu.
 */
export function planHardCount(snapDelay: number, rand: () => number = Math.random): number[] {
  const { FIRST_FAKE_MS, MIN_GAP_MS, SNAP_GUARD_MS, MAX_FAKES } = HARD_COUNT;
  const latest = snapDelay - SNAP_GUARD_MS;
  if (latest < FIRST_FAKE_MS) return [];

  const count = Math.floor(rand() * (MAX_FAKES + 1)); // 0..MAX_FAKES
  const times: number[] = [];
  let earliest = FIRST_FAKE_MS;
  for (let i = 0; i < count && earliest <= latest; i++) {
    // zostawiamy miejsce na pozostałe okrzyki
    const remaining = count - i - 1;
    const maxHere = Math.max(earliest, latest - remaining * MIN_GAP_MS);
    const t = Math.floor(earliest + rand() * (maxHere - earliest));
    times.push(t);
    earliest = t + MIN_GAP_MS;
  }
  return times;
}

/** Odpala onGo (wizualny snap) po losowym czasie; opcjonalnie hard count głosem. Zwraca funkcję anulującą. */
export const footballRoutine = (onGo: () => void): (() => void) => {
  const { pre_snap_time_limits, hardCount } = getConfig();
  const snapDelay = randomSnapDelay(pre_snap_time_limits);
  const ids: ReturnType<typeof setTimeout>[] = [];

  if (hardCount) {
    if (snapDelay > HARD_COUNT.SET_CALL_MS + HARD_COUNT.SNAP_GUARD_MS) {
      ids.push(setTimeout(() => shout("Set!"), HARD_COUNT.SET_CALL_MS));
    }
    for (const t of planHardCount(snapDelay)) {
      ids.push(setTimeout(() => shout(Math.random() < 0.5 ? "Hut!" : "Hut! Hut!"), t));
    }
  }

  ids.push(setTimeout(onGo, snapDelay));
  return () => {
    ids.forEach(clearTimeout);
    stopVoice();
  };
};
