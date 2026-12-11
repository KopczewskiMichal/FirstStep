import { evaluateStance, angleAt } from "./stanceCheck";

type XY = [number, number];
const ASPECT = 4 / 3;

/** Buduje 33 landmarki z punktów w "kwadratowych" jednostkach (x już przemnożone przez aspect). */
function pose(points: Record<number, XY>, visibility = 0.99) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility }));
  for (const [i, [x, y]] of Object.entries(points)) {
    lm[Number(i)] = { x: x / ASPECT, y, z: 0, visibility };
  }
  return [lm];
}

// Profil, zawodnik patrzy w prawo. Ziemia ~0.9.
const DLINE_GOOD = pose({
  0: [0.74, 0.6], // nos
  11: [0.62, 0.63], 12: [0.62, 0.63], // barki
  13: [0.63, 0.76], 14: [0.6, 0.72],
  15: [0.64, 0.88], 16: [0.55, 0.75], // ręka na ziemi + wolna
  23: [0.3, 0.62], 24: [0.3, 0.62], // biodra
  25: [0.4, 0.75], 26: [0.42, 0.75], // kolana
  27: [0.3, 0.9], 28: [0.32, 0.9], // kostki
});

const DLINE_HIPS_LOW = pose({
  0: [0.62, 0.48],
  11: [0.55, 0.55], 12: [0.55, 0.55],
  13: [0.6, 0.7], 14: [0.58, 0.7],
  15: [0.62, 0.88], 16: [0.6, 0.85],
  23: [0.3, 0.8], 24: [0.3, 0.8],
  25: [0.45, 0.78], 26: [0.45, 0.78],
  27: [0.32, 0.9], 28: [0.34, 0.9],
});

// Blok startowy: biodra lekko nad barkami, przednie kolano ~90, tylne ~130, ręce proste pod barkami.
const SPRINT_GOOD = pose({
  0: [0.8, 0.6],
  11: [0.7, 0.6], 12: [0.7, 0.6],
  13: [0.7, 0.75], 14: [0.7, 0.75],
  15: [0.68, 0.9], 16: [0.68, 0.9],
  23: [0.42, 0.52], 24: [0.42, 0.52],
  25: [0.56, 0.66], 26: [0.24, 0.62], // L przednia, R tylna
  27: [0.4, 0.86], 28: [0.18, 0.9],
});

describe("angleAt", () => {
  it("liczy kąt prosty", () => {
    expect(Math.round(angleAt({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }))).toBe(90);
  });
});

describe("evaluateStance", () => {
  it("zwraca visible=false bez landmarków", () => {
    expect(evaluateStance(null, "DLINE").visible).toBe(false);
    expect(evaluateStance([[]] as never, "SPRINT").visible).toBe(false);
  });

  it("zwraca visible=false przy niskiej widoczności", () => {
    const r = evaluateStance(pose({}, 0.1) as never, "DLINE", ASPECT);
    expect(r.visible).toBe(false);
  });

  it("dobry 3-point stance przechodzi wszystkie checki D-line", () => {
    const r = evaluateStance(DLINE_GOOD as never, "DLINE", ASPECT);
    if (!r.visible) throw new Error("not visible");
    expect(r.checks.filter((c) => !c.ok).map((c) => c.id)).toEqual([]);
    expect(r.good).toBe(true);
  });

  it("za nisko biodra -> fail 'back' z podpowiedzią o podniesieniu bioder", () => {
    const r = evaluateStance(DLINE_HIPS_LOW as never, "DLINE", ASPECT);
    if (!r.visible) throw new Error("not visible");
    const back = r.checks.find((c) => c.id === "back")!;
    expect(back.ok).toBe(false);
    expect(back.tip).toMatch(/raise/i);
    expect(r.good).toBe(false);
  });

  it("dobra pozycja w blokach przechodzi checki sprintu", () => {
    const r = evaluateStance(SPRINT_GOOD as never, "SPRINT", ASPECT);
    if (!r.visible) throw new Error("not visible");
    expect(r.checks.filter((c) => !c.ok).map((c) => `${c.id}:${c.value}`)).toEqual([]);
  });

  it("ten sam 3-point stance nie jest dobrą pozycją sprinterską", () => {
    const r = evaluateStance(DLINE_GOOD as never, "SPRINT", ASPECT);
    if (!r.visible) throw new Error("not visible");
    expect(r.good).toBe(false);
  });

  it("działa też gdy zawodnik patrzy w lewo (lustro)", () => {
    const mirrored = DLINE_GOOD.map((p) => p.map((l) => ({ ...l, x: 1 - l.x })));
    const r = evaluateStance(mirrored as never, "DLINE", ASPECT);
    if (!r.visible) throw new Error("not visible");
    expect(r.good).toBe(true);
  });
});
