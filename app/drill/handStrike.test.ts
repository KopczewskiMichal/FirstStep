import { HAND_RULES, HandStrikeTracker, recentHighCount } from "./handStrike";

const A = 4 / 3;
type XY = [number, number];

/**
 * Profil, zawodnik patrzy w prawo. Punkty w "kwadratowych" jednostkach (x już × aspect).
 * Barki (0.6, 0.6), biodra (0.3, 0.6) => tułów 0.3. `shift` przesuwa całe ciało do przodu.
 * Łokieć w połowie bark–nadgarstek (prosta ręka), chyba że podano `elbow`.
 */
function frame(wrist: XY, shift = 0, elbow?: XY) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
  const set = (i: number, [x, y]: XY) => (lm[i] = { x: (x + shift) / A, y, z: 0, visibility: 1 });
  const sh: XY = [0.6, 0.6];
  const el: XY = elbow ?? [(sh[0] + wrist[0]) / 2, (sh[1] + wrist[1]) / 2];
  set(0, [0.72, 0.58]);
  set(11, sh); set(12, sh);
  set(13, el); set(14, el);
  set(15, wrist); set(16, wrist);
  set(23, [0.3, 0.6]); set(24, [0.3, 0.6]);
  return lm;
}

function run(path: XY[], opts: { moveBody?: boolean; elbows?: (XY | undefined)[] } = {}) {
  const t = new HandStrikeTracker(A);
  const ground: XY = [0.62, 0.88];
  t.start(frame(ground), 0);
  path.forEach((w, i) => t.add(frame(w, opts.moveBody ? 0.03 * (i + 1) : 0, opts.elbows?.[i]), 50 * (i + 1)));
  return t.result(50);
}

describe("HandStrikeTracker", () => {
  it("airplane: prosto do przodu na wysokość klatki", () => {
    const r = run([[0.66, 0.8], [0.72, 0.7], [0.78, 0.62]]);
    expect(r).toMatchObject({ struck: true, style: "airplane", heightVerdict: "ok", windUp: false, loop: false });
    expect(r.strikeMs).toBe(50); // wyprost od 2. klatki (t=100), pierwszy ruch t=50
  });

  it("ruch całego ciała do przodu nie zmienia oceny", () => {
    expect(run([[0.66, 0.8], [0.72, 0.7], [0.78, 0.62]], { moveBody: true })).toMatchObject({ style: "airplane", heightVerdict: "ok" });
  });

  it("wyraźnie za wysoko", () => {
    const r = run([[0.68, 0.7], [0.74, 0.55], [0.76, 0.5]]);
    expect(r.heightVerdict).toBe("high");
    expect(r.height!).toBeGreaterThan(HAND_RULES.HIGH);
  });

  it("odrobinę wysoko to tylko 'slightlyHigh'", () => {
    const r = run([[0.68, 0.72], [0.74, 0.62], [0.78, 0.56]]);
    expect(r.heightVerdict).toBe("slightlyHigh");
  });

  it("helikopter: pętla górą przed wyprostem", () => {
    const r = run([[0.62, 0.45], [0.66, 0.3], [0.74, 0.45], [0.78, 0.62]]);
    expect(r).toMatchObject({ loop: true, style: "helicopter" });
  });

  it("helikopter: zamach do tyłu", () => {
    const r = run([[0.5, 0.8], [0.42, 0.7], [0.6, 0.66], [0.78, 0.62]]);
    expect(r).toMatchObject({ windUp: true, style: "helicopter" });
  });

  it("zgięte łokcie = brak wyprostu = brak uderzenia", () => {
    const bent: XY = [0.64, 0.75];
    const r = run([[0.7, 0.7], [0.72, 0.66]], { elbows: [bent, bent] });
    expect(r.struck).toBe(false);
  });

  it("isDone: po wyproście krótko, bez wyprostu po oknie czasowym", () => {
    const t = new HandStrikeTracker(A);
    t.start(frame([0.62, 0.88]), 0);
    t.add(frame([0.7, 0.8]), 100);
    expect(t.isDone(500, 50)).toBe(false);
    expect(t.isDone(50 + HAND_RULES.WINDOW_MS, 50)).toBe(true);
    t.add(frame([0.78, 0.62]), 600);
    expect(t.isDone(600 + HAND_RULES.AFTER_STRIKE_MS, 50)).toBe(true);
  });

  it("start bez pełnych landmarków zwraca false", () => {
    expect(new HandStrikeTracker(A).start([] as never, 0)).toBe(false);
  });
});

describe("recentHighCount", () => {
  it("liczy tylko wyraźnie wysokie z ostatnich n", () => {
    expect(recentHighCount(["high", "ok", "slightlyHigh", "high", null, "high"], 5)).toBe(2);
  });
});
