import { HISTORY_LIMIT, historyStore, historyToCsv, loadHistory, RepRecord, saveHistory } from "./history";

const at = Date.UTC(2026, 11, 11, 20, 0, 0);

describe("history", () => {
  beforeEach(() => localStorage.clear());

  it("zapisuje i odczytuje", () => {
    const reps: RepRecord[] = [
      { kind: "ok", ms: 300, at, mode: "DLINE" },
      { kind: "falseStart", at, mode: "SPRINT" },
    ];
    saveHistory(reps);
    expect(loadHistory()).toEqual(reps);
  });

  it("odrzuca śmieci i zepsuty JSON", () => {
    localStorage.setItem("drillHistory", JSON.stringify([{ kind: "ok" }, { kind: "ok", ms: 1, at, mode: "DLINE" }, 5]));
    expect(loadHistory()).toHaveLength(1);
    localStorage.setItem("drillHistory", "{oops");
    expect(loadHistory()).toEqual([]);
  });

  it("trzyma maksymalnie HISTORY_LIMIT wpisów", () => {
    const many = Array.from({ length: HISTORY_LIMIT + 20 }, (_, i): RepRecord => ({ kind: "ok", ms: i, at, mode: "DLINE" }));
    saveHistory(many);
    const loaded = loadHistory();
    expect(loaded).toHaveLength(HISTORY_LIMIT);
    expect(loaded[0]).toMatchObject({ ms: 20 });
  });

  it("CSV", () => {
    expect(historyToCsv([{ kind: "ok", ms: 312, getOffMs: 180, stance: 80, angle: 18, at, mode: "DLINE" }, { kind: "noMovement", at, mode: "SPRINT" }])).toBe(
      "timestamp,mode,result,reaction_ms,getoff_ms,stance_pct,getoff_angle_deg,read_call,read_correct,hands_style,hands_height,strike_ms\n2026-12-11T20:00:00.000Z,DLINE,ok,312,180,80,18,,,,,\n2026-12-11T20:00:00.000Z,SPRINT,noMovement,,,,,,,,,\n"
    );
  });
});

describe("historyStore", () => {
  beforeEach(() => {
    localStorage.clear();
    historyStore.__reset();
  });

  it("add zapisuje, powiadamia i zwraca nową referencję", () => {
    const l = jest.fn();
    const unsub = historyStore.subscribe(l);
    const before = historyStore.getSnapshot();
    historyStore.add({ kind: "ok", ms: 250, at, mode: "SPRINT" });
    const after = historyStore.getSnapshot();
    expect(after).not.toBe(before);
    expect(historyStore.getSnapshot()).toBe(after); // stabilna referencja
    expect(l).toHaveBeenCalledTimes(1);
    expect(loadHistory()).toHaveLength(1);
    unsub();
  });

  it("clear(mode) czyści tylko jeden tryb", () => {
    historyStore.add({ kind: "ok", ms: 250, at, mode: "SPRINT" });
    historyStore.add({ kind: "ok", ms: 300, at, mode: "DLINE" });
    historyStore.clear("SPRINT");
    expect(historyStore.getSnapshot().map((r) => r.mode)).toEqual(["DLINE"]);
  });
});
