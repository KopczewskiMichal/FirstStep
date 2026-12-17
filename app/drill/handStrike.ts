import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { angleAt } from "./stanceCheck";

/**
 * Ocena uderzenia rękami po snapie (D-line, kamera z boku, trening pod run).
 * "Airplane" = ręce idą prosto do przodu krótką drogą.
 * "Helikopter" = zamach do tyłu albo pętla/łuk górą przed wyprostem.
 * Pozycje nadgarstków liczymy względem WŁASNYCH barków (w długościach tułowia),
 * więc ruch całego ciała do przodu nie przeszkadza.
 */

export const HAND_RULES = {
  EXT_ELBOW_DEG: 150, // łokieć prawie prosty = wyprost
  EXT_FORWARD: 0.4, // nadgarstek przed barkiem o tyle tułowia
  HIGH: 0.2, // nadgarstek wyżej niż bark o > 0.2 tułowia = wyraźnie za wysoko
  SLIGHTLY_HIGH: 0.08, // 0.08–0.2 = "odrobinę wysoko" (tylko cicha uwaga)
  WINDUP_BACK: 0.25, // cofnięcie nadgarstka o tyle względem startu = zamach
  LOOP_RISE: 0.3, // nadgarstek wyżej niż start i koniec o tyle = pętla górą
  WINDOW_MS: 900, // tyle po pierwszym ruchu czekamy na uderzenie
  AFTER_STRIKE_MS: 80, // po wykryciu wyprostu chwilę jeszcze zbieramy
};

const L = { NOSE: 0, LS: 11, RS: 12, LE: 13, RE: 14, LW: 15, RW: 16, LH: 23, RH: 24 };
const NEEDED = [L.NOSE, L.LS, L.RS, L.LE, L.RE, L.LW, L.RW, L.LH, L.RH];

export type HandHeight = "ok" | "slightlyHigh" | "high";

export interface HandStrikeResult {
  struck: boolean;
  strikeMs: number | null; // od pierwszego ruchu do wyprostu
  height: number | null; // + = nadgarstek nad barkiem (w tułowiach)
  heightVerdict: HandHeight | null;
  windUp: boolean;
  loop: boolean;
  style: "airplane" | "helicopter" | null;
}

interface Sample {
  t: number;
  f: [number, number]; // do przodu (L, P)
  h: [number, number]; // w górę względem barku (L, P)
  elbow: [number, number];
}

const ok = (lm?: NormalizedLandmark[]) => !!lm && NEEDED.every((i) => !!lm[i]);

export class HandStrikeTracker {
  private samples: Sample[] = [];
  private dir = 1;
  private torso = 0.25;
  private strikeAt: number | null = null;

  constructor(private aspect = 4 / 3) {}

  /** Pozycja z SET — ustala kierunek i skalę. */
  start(base: NormalizedLandmark[] | undefined, t: number): boolean {
    this.samples = [];
    this.strikeAt = null;
    if (!ok(base)) return false;
    const b = base!;
    const sx = ((b[L.LS].x + b[L.RS].x) / 2) * this.aspect, sy = (b[L.LS].y + b[L.RS].y) / 2;
    const hx = ((b[L.LH].x + b[L.RH].x) / 2) * this.aspect, hy = (b[L.LH].y + b[L.RH].y) / 2;
    this.torso = Math.hypot(sx - hx, sy - hy) || 0.25;
    this.dir = Math.sign(b[L.NOSE].x * this.aspect - hx) || 1;
    this.add(b, t);
    return true;
  }

  add(lm: NormalizedLandmark[] | undefined, t: number) {
    if (!ok(lm)) return;
    const p = lm!;
    const a = this.aspect;
    const sx = ((p[L.LS].x + p[L.RS].x) / 2) * a, sy = (p[L.LS].y + p[L.RS].y) / 2;
    const f = (w: number) => ((p[w].x * a - sx) * this.dir) / this.torso;
    const h = (w: number) => (sy - p[w].y) / this.torso;
    const pt = (i: number) => ({ x: p[i].x * a, y: p[i].y });
    const s: Sample = {
      t,
      f: [f(L.LW), f(L.RW)],
      h: [h(L.LW), h(L.RW)],
      elbow: [angleAt(pt(L.LS), pt(L.LE), pt(L.LW)), angleAt(pt(L.RS), pt(L.RE), pt(L.RW))],
    };
    this.samples.push(s);
    if (this.strikeAt === null && this.strikeArm(s) !== null) this.strikeAt = t;
  }

  private strikeArm(s: Sample): 0 | 1 | null {
    const ext = (i: 0 | 1) => s.elbow[i] >= HAND_RULES.EXT_ELBOW_DEG && s.f[i] >= HAND_RULES.EXT_FORWARD;
    if (ext(0) && ext(1)) return s.f[0] >= s.f[1] ? 0 : 1;
    return ext(0) ? 0 : ext(1) ? 1 : null;
  }

  /** Czy można już wystawić ocenę. */
  isDone(now: number, firstMoveAt: number) {
    if (this.strikeAt !== null) return now - this.strikeAt >= HAND_RULES.AFTER_STRIKE_MS;
    return now - firstMoveAt >= HAND_RULES.WINDOW_MS;
  }

  result(firstMoveAt: number): HandStrikeResult {
    const empty: HandStrikeResult = { struck: false, strikeMs: null, height: null, heightVerdict: null, windUp: false, loop: false, style: null };
    if (this.samples.length < 2) return empty;
    const idx = this.samples.findIndex((s) => this.strikeArm(s) !== null);
    if (idx < 0) return empty;

    const first = this.samples[idx];
    const arm = this.strikeArm(first)!;
    const path = this.samples.slice(0, idx + 1);
    const start = path[0];

    // Kontakt = najdalszy wyprost tej ręki w trakcie fazy wyprostu.
    let contact = first;
    for (let i = idx + 1; i < this.samples.length; i++) {
      const s = this.samples[i];
      if (s.elbow[arm] < HAND_RULES.EXT_ELBOW_DEG || s.f[arm] < HAND_RULES.EXT_FORWARD) break;
      if (s.f[arm] > contact.f[arm]) contact = s;
    }
    const height = contact.h[arm];
    const heightVerdict: HandHeight = height > HAND_RULES.HIGH ? "high" : height > HAND_RULES.SLIGHTLY_HIGH ? "slightlyHigh" : "ok";
    const minF = Math.min(...path.map((s) => s.f[arm]));
    const maxH = Math.max(...path.map((s) => s.h[arm]));
    const windUp = start.f[arm] - minF > HAND_RULES.WINDUP_BACK;
    const loop = maxH - Math.max(start.h[arm], height) > HAND_RULES.LOOP_RISE;

    return {
      struck: true,
      strikeMs: Math.max(0, Math.round(first.t - firstMoveAt)),
      height: Math.round(height * 100) / 100,
      heightVerdict,
      windUp,
      loop,
      style: windUp || loop ? "helicopter" : "airplane",
    };
  }
}

/** Ile z ostatnich `n` powtórzeń miało wyraźnie za wysokie ręce. */
export const recentHighCount = (heights: (HandHeight | null | undefined)[], n = 5) =>
  heights.slice(-n).filter((h) => h === "high").length;
