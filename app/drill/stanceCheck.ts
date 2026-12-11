import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { DrillMode } from "./settings";

/**
 * Prosta ocena stance'u z jednej klatki MediaPipe Pose.
 * Zakłada kamerę z boku (profil), całe ciało w kadrze.
 *
 * Wszystkie odległości są liczone względem długości tułowia (bark–biodro),
 * więc nie zależą od tego, jak daleko stoi telefon.
 * Progi są w STANCE_RULES — śmiało stroić pod siebie.
 */

export const STANCE_RULES = {
  MIN_VISIBILITY: 0.5,
  DLINE: {
    handDownMax: 0.3, // (kostka.y - nadgarstek.y) / tułów
    backTiltMaxDeg: 25, // kąt pleców względem poziomu
    kneeDeg: [80, 140] as [number, number],
    handOffset: [-0.15, 0.5] as [number, number], // nadgarstek przed barkiem (+) / za (-), / tułów
    headDropMax: 0.25, // nos poniżej linii barków, / tułów
  },
  SPRINT: {
    handsDownMax: 0.3,
    hipsAboveShoulders: [0.0, 0.45] as [number, number], // (bark.y - biodro.y) / tułów
    frontKneeDeg: [80, 110] as [number, number],
    rearKneeDeg: [110, 150] as [number, number],
    shouldersOverHands: [-0.05, 0.35] as [number, number],
    elbowMinDeg: 150,
  },
};

export interface StanceCheckItem {
  id: string;
  label: string;
  ok: boolean;
  value: string;
  tip: string | null; // co poprawić, null gdy ok
}

export type StanceResult =
  | { visible: false; message: string }
  | { visible: true; mode: DrillMode; checks: StanceCheckItem[]; passed: number; total: number; good: boolean };

interface P {
  x: number;
  y: number;
}

const L = {
  NOSE: 0,
  L_SHOULDER: 11, R_SHOULDER: 12,
  L_ELBOW: 13, R_ELBOW: 14,
  L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24,
  L_KNEE: 25, R_KNEE: 26,
  L_ANKLE: 27, R_ANKLE: 28,
};

const REQUIRED = [L.NOSE, L.L_SHOULDER, L.R_SHOULDER, L.L_WRIST, L.R_WRIST, L.L_HIP, L.R_HIP, L.L_KNEE, L.R_KNEE, L.L_ANKLE, L.R_ANKLE];

const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

/** Kąt w stopniach w punkcie b (a-b-c). */
export const angleAt = (a: P, b: P, c: P) => {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
};

const inRange = (v: number, [lo, hi]: [number, number]) => v >= lo && v <= hi;
const deg = (v: number) => `${Math.round(v)}°`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * @param landmarks wynik PoseLandmarker (bierzemy pierwszą osobę)
 * @param aspect szerokość / wysokość klatki — x i y MediaPipe są znormalizowane osobno
 */
export function evaluateStance(
  landmarks: NormalizedLandmark[][] | null | undefined,
  mode: DrillMode,
  aspect = 4 / 3
): StanceResult {
  const person = landmarks?.[0];
  if (!person || person.length < 29 || REQUIRED.some((i) => !person[i])) {
    return { visible: false, message: "Get your full body in frame" };
  }

  const avgVis = REQUIRED.reduce((s, i) => s + (person[i].visibility ?? 1), 0) / REQUIRED.length;
  if (avgVis < STANCE_RULES.MIN_VISIBILITY) {
    return { visible: false, message: "Full body not visible — side-on to the camera, head to ankles" };
  }

  const p = (i: number): P => ({ x: person[i].x * aspect, y: person[i].y });

  const shoulder = mid(p(L.L_SHOULDER), p(L.R_SHOULDER));
  const hip = mid(p(L.L_HIP), p(L.R_HIP));
  const nose = p(L.NOSE);
  const torso = dist(shoulder, hip);
  if (torso < 0.03) return { visible: false, message: "Move closer to the camera" };

  // Kierunek, w którym patrzy zawodnik: głowa jest przed biodrami.
  const dir = Math.sign(nose.x - hip.x) || 1;
  const fwd = (a: P, b: P) => ((a.x - b.x) * dir) / torso; // o ile a jest przed b (w tułowiach)

  const lw = p(L.L_WRIST), rw = p(L.R_WRIST);
  const la = p(L.L_ANKLE), ra = p(L.R_ANKLE);
  const groundY = Math.max(la.y, ra.y);
  const kneeL = angleAt(p(L.L_HIP), p(L.L_KNEE), la);
  const kneeR = angleAt(p(L.R_HIP), p(L.R_KNEE), ra);

  const checks: StanceCheckItem[] = [];
  const add = (id: string, label: string, ok: boolean, value: string, tip: string) =>
    checks.push({ id, label, ok, value, tip: ok ? null : tip });

  if (mode === "DLINE") {
    const R = STANCE_RULES.DLINE;
    const downHand = lw.y > rw.y ? lw : rw;

    const handGap = (groundY - downHand.y) / torso;
    add("hand", "Hand down", handGap <= R.handDownMax, pct(handGap), "Get your hand on the ground (3-point stance)");

    const tilt = (Math.atan2(Math.abs(shoulder.y - hip.y), Math.abs(shoulder.x - hip.x)) * 180) / Math.PI;
    const hipsLower = hip.y > shoulder.y;
    add(
      "back",
      "Flat back",
      tilt <= R.backTiltMaxDeg,
      deg(tilt),
      hipsLower ? "Hips too low — raise them to shoulder level" : "Hips too high — sink them, back parallel to the ground"
    );

    const knee = (kneeL + kneeR) / 2;
    add(
      "knees",
      "Knee bend",
      inRange(knee, R.kneeDeg),
      deg(knee),
      knee > R.kneeDeg[1] ? "Bend your knees more — load the hips" : "Too deep — come up a bit (knees ~90–130°)"
    );

    const handOff = fwd(downHand, shoulder);
    add(
      "handpos",
      "Hand under shoulder",
      inRange(handOff, R.handOffset),
      pct(handOff),
      handOff > R.handOffset[1] ? "Hand too far out — bring it closer, under your shoulder" : "Hand behind shoulder — reach slightly forward"
    );

    const headDrop = (nose.y - shoulder.y) / torso;
    add("head", "Head up", headDrop <= R.headDropMax, pct(headDrop), "Head up — eyes on the ball / your man");
  } else {
    const R = STANCE_RULES.SPRINT;

    const handsGap = (groundY - Math.min(lw.y, rw.y)) / torso;
    add("hands", "Both hands down", handsGap <= R.handsDownMax, pct(handsGap), "Put both hands on the line");

    const hipRise = (shoulder.y - hip.y) / torso;
    add(
      "hips",
      "Hips above shoulders",
      inRange(hipRise, R.hipsAboveShoulders),
      pct(hipRise),
      hipRise < R.hipsAboveShoulders[0] ? "Raise your hips slightly above your shoulders" : "Hips too high — lower them a bit"
    );

    // Przednia noga = kostka bardziej z przodu.
    const leftFront = fwd(la, ra) > 0;
    const front = leftFront ? kneeL : kneeR;
    const rear = leftFront ? kneeR : kneeL;
    add(
      "front",
      "Front knee ~90°",
      inRange(front, R.frontKneeDeg),
      deg(front),
      front > R.frontKneeDeg[1] ? "Front knee too open — bring hips back/down (~90°)" : "Front knee too closed — raise hips a little"
    );
    add(
      "rear",
      "Rear knee ~120–135°",
      inRange(rear, R.rearKneeDeg),
      deg(rear),
      rear > R.rearKneeDeg[1] ? "Rear leg too straight — bend it more" : "Rear knee too bent — raise hips / move the block back"
    );

    const lean = fwd(shoulder, mid(lw, rw));
    add(
      "lean",
      "Shoulders over hands",
      inRange(lean, R.shouldersOverHands),
      pct(lean),
      lean < R.shouldersOverHands[0] ? "Shift your weight forward — shoulders over the hands" : "Too far forward — ease back a little"
    );

    const elbow = (angleAt(p(L.L_SHOULDER), p(L.L_ELBOW), lw) + angleAt(p(L.R_SHOULDER), p(L.R_ELBOW), rw)) / 2;
    add("arms", "Arms straight", elbow >= R.elbowMinDeg, deg(elbow), "Lock your arms — straight, not bent");
  }

  const passed = checks.filter((c) => c.ok).length;
  return { visible: true, mode, checks, passed, total: checks.length, good: passed === checks.length };
}
