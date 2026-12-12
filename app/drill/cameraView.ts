import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

/**
 * Rozpoznanie ustawienia kamery: z PRZODU (barki szeroko w poziomie)
 * czy z BOKU (barki prawie się pokrywają). Służy do automatycznego wyboru
 * drillu D-line: bok = GET-OFF, przód = BLOCK READS.
 */
export type CameraView = "FRONT" | "SIDE";

export const VIEW_RULES = {
  FRONT_MIN: 0.6, // szerokość barków / tułów powyżej => przód
  SIDE_MAX: 0.35, // poniżej => bok; pomiędzy (ujęcie 3/4) => bez zmiany
  MIN_VISIBILITY: 0.5,
  STABLE_READINGS: 8, // tyle zgodnych odczytów z rzędu (~1.2 s przy 150 ms), zanim przełączymy
};

const LS = 11, RS = 12, LH = 23, RH = 24;

/** Pojedynczy odczyt; null gdy niepewnie (3/4, słaba widoczność, brak punktów). */
export function classifyView(lm: NormalizedLandmark[] | undefined, aspect: number): CameraView | null {
  if (!lm || ![LS, RS, LH, RH].every((i) => lm[i])) return null;
  const vis = [LS, RS, LH, RH].reduce((s, i) => s + (lm[i].visibility ?? 1), 0) / 4;
  if (vis < VIEW_RULES.MIN_VISIBILITY) return null;

  const shoulderW = Math.abs(lm[LS].x - lm[RS].x) * aspect;
  const torso = Math.hypot(
    ((lm[LS].x + lm[RS].x) / 2 - (lm[LH].x + lm[RH].x) / 2) * aspect,
    (lm[LS].y + lm[RS].y) / 2 - (lm[LH].y + lm[RH].y) / 2
  );
  if (torso < 0.03) return null;
  const ratio = shoulderW / torso;
  if (ratio >= VIEW_RULES.FRONT_MIN) return "FRONT";
  if (ratio <= VIEW_RULES.SIDE_MAX) return "SIDE";
  return null;
}

/** Przełącza dopiero po N zgodnych odczytach z rzędu — chwilowy obrót nie zmienia trybu. */
export class StableView {
  private candidate: CameraView | null = null;
  private count = 0;
  current: CameraView | null = null;

  constructor(private needed = VIEW_RULES.STABLE_READINGS) {}

  /** Zwraca nowy widok, gdy się zmienił (inaczej null). */
  push(reading: CameraView | null): CameraView | null {
    if (reading === null) return null; // niepewny odczyt nie przerywa ani nie buduje serii
    if (reading === this.current) {
      this.candidate = null;
      this.count = 0;
      return null;
    }
    if (reading !== this.candidate) {
      this.candidate = reading;
      this.count = 0;
    }
    if (++this.count >= this.needed) {
      this.current = reading;
      this.candidate = null;
      this.count = 0;
      return reading;
    }
    return null;
  }
}
