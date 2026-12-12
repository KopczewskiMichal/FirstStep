import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

/**
 * Filtr One Euro (Casiez et al. 2012): mocno wygładza drgania w bezruchu,
 * a przy szybkim ruchu prawie nie dodaje opóźnienia.
 *  - minCutoff [Hz]: niżej = gładziej w bezruchu, ale więcej laga
 *  - beta: im wyżej, tym szybciej filtr "puszcza" przy ruchu
 */
export const ONE_EURO_DEFAULTS = { minCutoff: 1, beta: 5, dCutoff: 1 };

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuroFilter {
  private x: number | null = null;
  private dx = 0;
  private t = 0;

  constructor(
    private minCutoff = ONE_EURO_DEFAULTS.minCutoff,
    private beta = ONE_EURO_DEFAULTS.beta,
    private dCutoff = ONE_EURO_DEFAULTS.dCutoff
  ) {}

  /** @param tMs czas próbki w ms */
  filter(value: number, tMs: number): number {
    if (this.x === null) {
      this.x = value;
      this.t = tMs;
      return value;
    }
    const dt = Math.max((tMs - this.t) / 1000, 1e-3);
    this.t = tMs;
    const rawDx = (value - this.x) / dt;
    this.dx += alpha(this.dCutoff, dt) * (rawDx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }

  reset() {
    this.x = null;
    this.dx = 0;
  }
}

/** Wygładza wszystkie landmarki jednej osoby (x, y, z). Bez alokacji filtrów co klatkę. */
export class LandmarkSmoother {
  private filters: OneEuroFilter[][] = [];

  constructor(private params = ONE_EURO_DEFAULTS) {}

  smooth(landmarks: NormalizedLandmark[], tMs: number): NormalizedLandmark[] {
    if (this.filters.length !== landmarks.length) {
      const { minCutoff, beta, dCutoff } = this.params;
      this.filters = landmarks.map(() => [0, 1, 2].map(() => new OneEuroFilter(minCutoff, beta, dCutoff)));
    }
    return landmarks.map((l, i) => {
      const [fx, fy, fz] = this.filters[i];
      return { ...l, x: fx.filter(l.x, tMs), y: fy.filter(l.y, tMs), z: fz.filter(l.z, tMs) };
    });
  }

  reset() {
    this.filters.forEach((f) => f.forEach((x) => x.reset()));
  }
}
