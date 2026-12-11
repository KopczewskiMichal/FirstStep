import { LandmarkSmoother, OneEuroFilter } from "./oneEuro";

// deterministyczny biały szum (LCG), amplituda ~ drgań MediaPipe w bezruchu
const noiseSeq = (() => {
  let seed = 1;
  return Array.from({ length: 400 }, () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647 - 0.5) * 0.01;
  });
})();
const noise = (i: number) => noiseSeq[i % noiseSeq.length];
const std = (a: number[]) => {
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
};

describe("OneEuroFilter", () => {
  it("stała wartość zostaje stała", () => {
    const f = new OneEuroFilter();
    for (let i = 0; i < 30; i++) expect(f.filter(0.5, i * 33)).toBeCloseTo(0.5, 10);
  });

  it("w bezruchu wyraźnie zmniejsza drgania", () => {
    const f = new OneEuroFilter();
    const raw: number[] = [], out: number[] = [];
    for (let i = 0; i < 120; i++) {
      const v = 0.5 + noise(i);
      raw.push(v);
      out.push(f.filter(v, i * 33));
    }
    expect(std(out.slice(20))).toBeLessThan(std(raw.slice(20)) * 0.5);
  });

  it("szybko dogania duży, szybki ruch (mały lag)", () => {
    const f = new OneEuroFilter();
    for (let i = 0; i < 30; i++) f.filter(0.3, i * 33);
    let v = 0;
    for (let i = 30; i < 36; i++) v = f.filter(0.6, i * 33); // skok o 0.3 w 6 klatek (~200 ms)
    expect(v).toBeGreaterThan(0.55);
  });

  it("reset zaczyna od nowej wartości", () => {
    const f = new OneEuroFilter();
    f.filter(0.1, 0);
    f.reset();
    expect(f.filter(0.9, 33)).toBe(0.9);
  });
});

describe("LandmarkSmoother", () => {
  it("wygładza x/y/z i zachowuje inne pola", () => {
    const s = new LandmarkSmoother();
    const lm = (i: number) => [{ x: 0.5 + noise(i), y: 0.5 - noise(i), z: noise(i), visibility: 0.9 }];
    let out = s.smooth(lm(0), 0);
    for (let i = 1; i < 60; i++) out = s.smooth(lm(i), i * 33);
    expect(out[0].visibility).toBe(0.9);
    expect(Math.abs(out[0].x - 0.5)).toBeLessThan(0.004);
  });
});
