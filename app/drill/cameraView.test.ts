import { classifyView, StableView, VIEW_RULES } from "./cameraView";

const A = 4 / 3;
const lm = (shoulders: [number, number], hips: [number, number], y = [0.4, 0.6], visibility = 1) => {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility }));
  p[11] = { x: shoulders[0], y: y[0], z: 0, visibility };
  p[12] = { x: shoulders[1], y: y[0], z: 0, visibility };
  p[23] = { x: hips[0], y: y[1], z: 0, visibility };
  p[24] = { x: hips[1], y: y[1], z: 0, visibility };
  return p;
};

describe("classifyView", () => {
  it("przodem: barki szeroko", () => {
    expect(classifyView(lm([0.6, 0.4], [0.56, 0.44]), A)).toBe("FRONT");
  });

  it("przodem w 3-point stance (tułów skrócony perspektywą) dalej przód", () => {
    expect(classifyView(lm([0.6, 0.4], [0.56, 0.44], [0.55, 0.62]), A)).toBe("FRONT");
  });

  it("bokiem stojąc: barki się pokrywają", () => {
    expect(classifyView(lm([0.51, 0.5], [0.5, 0.5]), A)).toBe("SIDE");
  });

  it("bokiem w stance: tułów poziomo", () => {
    expect(classifyView(lm([0.62, 0.61], [0.35, 0.36], [0.6, 0.62]), A)).toBe("SIDE");
  });

  it("ujęcie 3/4 = niepewnie", () => {
    expect(classifyView(lm([0.55, 0.47], [0.52, 0.48]), A)).toBeNull();
  });

  it("słaba widoczność / brak punktów = null", () => {
    expect(classifyView(lm([0.6, 0.4], [0.56, 0.44], [0.4, 0.6], 0.2), A)).toBeNull();
    expect(classifyView([] as never, A)).toBeNull();
  });
});

describe("StableView", () => {
  it("przełącza dopiero po N zgodnych odczytach", () => {
    const s = new StableView(3);
    expect(s.push("SIDE")).toBeNull();
    expect(s.push("SIDE")).toBeNull();
    expect(s.push("SIDE")).toBe("SIDE");
    expect(s.current).toBe("SIDE");
  });

  it("chwilowy obrót nie zmienia widoku", () => {
    const s = new StableView(3);
    ["SIDE", "SIDE", "SIDE"].forEach((r) => s.push(r as "SIDE"));
    expect(s.push("FRONT")).toBeNull();
    expect(s.push("SIDE")).toBeNull(); // seria FRONT przerwana
    expect(s.push("FRONT")).toBeNull();
    expect(s.push("FRONT")).toBeNull();
    expect(s.push("FRONT")).toBe("FRONT");
  });

  it("niepewne odczyty są ignorowane", () => {
    const s = new StableView(2);
    expect(s.push("FRONT")).toBeNull();
    expect(s.push(null)).toBeNull();
    expect(s.push("FRONT")).toBe("FRONT");
  });

  it("domyślnie ~1.2 s przy odczycie co 150 ms", () => {
    expect(VIEW_RULES.STABLE_READINGS * 150).toBeGreaterThanOrEqual(1000);
  });
});
