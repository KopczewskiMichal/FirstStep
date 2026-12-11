import { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { getPreSnapTimeLimits } from "./settings";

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

/** Odpala onGo po losowym czasie. Zwraca funkcję anulującą. */
export const footballRoutine = (onGo: () => void): (() => void) => {
  const id = setTimeout(onGo, randomSnapDelay(getPreSnapTimeLimits()));
  return () => clearTimeout(id);
};
