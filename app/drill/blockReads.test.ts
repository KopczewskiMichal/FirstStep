import { classifyStep, footMotion, judgeRead, pickBlock, stepStarted } from "./blockReads";

const A = 4 / 3;

/**
 * Zawodnik przodem do kamery, obraz NIEodbity: jego lewa strona = większe x.
 * Przesunięcia stóp podajemy w układzie obrazu.
 */
function body(lAnk: [number, number] = [0, 0], rAnk: [number, number] = [0, 0]) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
  lm[11] = { x: 0.55, y: 0.4, z: 0, visibility: 1 }; // lewy bark
  lm[12] = { x: 0.45, y: 0.4, z: 0, visibility: 1 };
  lm[23] = { x: 0.54, y: 0.6, z: 0, visibility: 1 }; // lewe biodro
  lm[24] = { x: 0.46, y: 0.6, z: 0, visibility: 1 };
  lm[27] = { x: 0.56 + lAnk[0], y: 0.9 + lAnk[1], z: 0, visibility: 1 }; // lewa kostka
  lm[28] = { x: 0.44 + rAnk[0], y: 0.9 + rAnk[1], z: 0, visibility: 1 };
  return lm;
}

const base = body();

describe("block reads", () => {
  it("pickBlock losuje wszystkie trzy", () => {
    expect([pickBlock(0), pickBlock(0.5), pickBlock(0.99)]).toEqual(["DOWN", "REACH", "BASE"]);
  });

  it("brak ruchu = brak kroku", () => {
    const m = footMotion(base, body([0.005, 0], [0, 0.003]), "LEFT", A);
    expect(stepStarted(m)).toBe(false);
    expect(classifyStep(m)).toBeNull();
  });

  // Piłka po LEWEJ zawodnika: inside = jego lewa = +x w obrazie, lewa noga = wewnętrzna.
  it("DOWN dobrze: lewa (wewn.) noga w lewo (do środka)", () => {
    const step = classifyStep(footMotion(base, body([0.08, 0.02]), "LEFT", A));
    expect(step).toEqual({ foot: "inside", dir: "inside" });
    expect(judgeRead("DOWN", step).correct).toBe(true);
  });

  it("REACH dobrze: prawa (zewn.) noga w prawo", () => {
    const step = classifyStep(footMotion(base, body([0, 0], [-0.08, 0.02]), "LEFT", A));
    expect(step).toEqual({ foot: "outside", dir: "outside" });
    expect(judgeRead("REACH", step).correct).toBe(true);
  });

  it("BASE dobrze: wewn. noga prosto do przodu", () => {
    const step = classifyStep(footMotion(base, body([0.005, 0.06]), "LEFT", A));
    expect(step).toEqual({ foot: "inside", dir: "forward" });
    expect(judgeRead("BASE", step).correct).toBe(true);
  });

  it("zła noga na DOWN", () => {
    const v = judgeRead("DOWN", classifyStep(footMotion(base, body([0, 0], [0.08, 0.02]), "LEFT", A)));
    expect(v).toMatchObject({ footOk: false, dirOk: true, correct: false });
  });

  it("piłka po PRAWEJ odwraca inside/outside", () => {
    // ten sam ruch lewej nogi w lewo — teraz to zewnętrzna noga na zewnątrz = REACH
    const step = classifyStep(footMotion(base, body([0.08, 0.02]), "RIGHT", A));
    expect(step).toEqual({ foot: "outside", dir: "outside" });
    expect(judgeRead("REACH", step).correct).toBe(true);
  });

  it("działa na obrazie odbitym (lustro)", () => {
    const mirror = (lm: ReturnType<typeof body>) => lm.map((l) => ({ ...l, x: 1 - l.x }));
    const step = classifyStep(footMotion(mirror(base), mirror(body([0.08, 0.02])), "LEFT", A));
    expect(step).toEqual({ foot: "inside", dir: "inside" });
  });

  it("brak kroku = zła odpowiedź", () => {
    expect(judgeRead("BASE", null)).toMatchObject({ foot: null, correct: false });
  });
});

describe("BLOCK_COLORS", () => {
  it("każdy blok ma inny kolor i wyraźnie inną jasność", () => {
    const { BLOCK_COLORS } = jest.requireActual("./blockReads");
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const l = (["DOWN", "REACH", "BASE"] as const).map((c) => lum(BLOCK_COLORS[c].bg)).sort();
    expect(new Set(l).size).toBe(3);
    expect(l[2] - l[0]).toBeGreaterThan(0.3);
  });
});
