import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

/**
 * Drill "block reads" (D-line): na snapie pokazujemy typ bloku, zawodnik
 * ma zrobić pierwszy krok właściwą nogą we właściwą stronę.
 * Kamera Z PRZODU (zawodnik patrzy w obiektyw), całe ciało w kadrze.
 */

export type BlockCall = "DOWN" | "REACH" | "BASE";
export type BallSide = "LEFT" | "RIGHT"; // po której stronie zawodnika jest piłka
export type Foot = "inside" | "outside";
export type StepDir = "inside" | "outside" | "forward" | "back";

export const BLOCK_CALLS: BlockCall[] = ["DOWN", "REACH", "BASE"];

/** Czego oczekujemy na każdy blok — stroić pod technikę drużyny. */
export const EXPECTED_STEP: Record<BlockCall, { foot: Foot; dir: StepDir; cue: string }> = {
  DOWN: { foot: "inside", dir: "inside", cue: "Inside foot, squeeze down inside" },
  REACH: { foot: "outside", dir: "outside", cue: "Outside foot, step out — keep outside leverage" },
  BASE: { foot: "inside", dir: "forward", cue: "Inside foot, short power step forward" },
};

/**
 * Kolor na cały ekran na snapie — czytelny z daleka, bez czytania napisu.
 * Różne odcienie I jasność (niebieski ciemny, czerwony średni, żółty jasny),
 * więc rozróżnialne też przy daltonizmie czerwono-zielonym.
 */
export const BLOCK_COLORS: Record<BlockCall, { bg: string; text: string; name: string }> = {
  DOWN: { bg: "#2563eb", text: "#ffffff", name: "blue" },
  REACH: { bg: "#dc2626", text: "#ffffff", name: "red" },
  BASE: { bg: "#facc15", text: "#000000", name: "yellow" },
};

export const READ_RULES = {
  STEP_START_TORSO: 0.15, // stopa przesunięta o tyle tułowia = start kroku
  EVAL_DELAY_MS: 450, // oceniamy po tylu ms od startu kroku (stopa zdążyła wylądować)
  FORWARD_RATIO: 0.7, // |bok| < 0.7 × przód => krok "do przodu"
};

const L_HIP = 23, R_HIP = 24, L_SH = 11, R_SH = 12, L_ANK = 27, R_ANK = 28;

export const pickBlock = (rand = Math.random()): BlockCall => BLOCK_CALLS[Math.min(BLOCK_CALLS.length - 1, Math.floor(rand * BLOCK_CALLS.length))];

interface Disp {
  lat: number; // + = w stronę piłki (inside)
  fwd: number; // + = w stronę kamery
  mag: number;
}

export interface FootMotion {
  inside: Disp;
  outside: Disp;
  torso: number; // długość tułowia w jednostkach y
}

const has = (lm: NormalizedLandmark[] | undefined, ...idx: number[]) => !!lm && idx.every((i) => !!lm[i]);

/**
 * Przesunięcia stóp względem pozycji z SET, w układzie zawodnika.
 * Kierunek "lewo zawodnika" bierzemy z jego bioder — działa niezależnie od lustra kamery.
 */
export function footMotion(
  base: NormalizedLandmark[] | undefined,
  cur: NormalizedLandmark[] | undefined,
  ballSide: BallSide,
  aspect: number
): FootMotion | null {
  if (!has(base, L_HIP, R_HIP, L_SH, R_SH, L_ANK, R_ANK) || !has(cur, L_ANK, R_ANK)) return null;
  const b = base!, c = cur!;

  const leftSign = Math.sign(b[L_HIP].x - b[R_HIP].x) || 1; // +1: lewa strona zawodnika = większe x
  const insideSign = ballSide === "LEFT" ? leftSign : -leftSign;
  const torso = Math.abs((b[L_SH].y + b[R_SH].y) / 2 - (b[L_HIP].y + b[R_HIP].y) / 2) || 0.2;

  const disp = (i: number): Disp => {
    const dx = (c[i].x - b[i].x) * aspect;
    const dy = c[i].y - b[i].y; // stopa bliżej kamery => niżej w kadrze
    return { lat: dx * insideSign, fwd: dy, mag: Math.hypot(dx, dy) };
  };

  const insideIdx = ballSide === "LEFT" ? L_ANK : R_ANK;
  const outsideIdx = insideIdx === L_ANK ? R_ANK : L_ANK;
  return { inside: disp(insideIdx), outside: disp(outsideIdx), torso };
}

export const stepStarted = (m: FootMotion | null) =>
  !!m && Math.max(m.inside.mag, m.outside.mag) > READ_RULES.STEP_START_TORSO * m.torso;

export function classifyStep(m: FootMotion | null): { foot: Foot; dir: StepDir } | null {
  if (!stepStarted(m)) return null;
  const foot: Foot = m!.inside.mag >= m!.outside.mag ? "inside" : "outside";
  const d = m![foot];
  let dir: StepDir;
  if (Math.abs(d.lat) < READ_RULES.FORWARD_RATIO * Math.abs(d.fwd)) dir = d.fwd >= 0 ? "forward" : "back";
  else dir = d.lat > 0 ? "inside" : "outside";
  return { foot, dir };
}

export interface ReadVerdict {
  call: BlockCall;
  foot: Foot | null;
  dir: StepDir | null;
  footOk: boolean;
  dirOk: boolean;
  correct: boolean;
}

export function judgeRead(call: BlockCall, step: { foot: Foot; dir: StepDir } | null): ReadVerdict {
  const exp = EXPECTED_STEP[call];
  const footOk = step?.foot === exp.foot;
  const dirOk = step?.dir === exp.dir;
  return { call, foot: step?.foot ?? null, dir: step?.dir ?? null, footOk, dirOk, correct: footOk && dirOk };
}
