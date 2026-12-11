import { footballRoutine, HARD_COUNT, planHardCount } from "./footballDrillUtils";
import * as settings from "./settings";
import * as voice from "./voice";

jest.mock("./voice", () => ({ shout: jest.fn(), stopVoice: jest.fn() }));

const seq = (...vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe("planHardCount", () => {
  it("fake'i są w oknie [FIRST_FAKE, snap - GUARD] i z odstępem MIN_GAP", () => {
    for (let k = 0; k < 500; k++) {
      const snap = 2000 + Math.random() * 6000;
      const t = planHardCount(snap);
      expect(t.length).toBeLessThanOrEqual(HARD_COUNT.MAX_FAKES);
      t.forEach((x, i) => {
        expect(x).toBeGreaterThanOrEqual(HARD_COUNT.FIRST_FAKE_MS);
        expect(x).toBeLessThanOrEqual(snap - HARD_COUNT.SNAP_GUARD_MS);
        if (i > 0) expect(x - t[i - 1]).toBeGreaterThanOrEqual(HARD_COUNT.MIN_GAP_MS);
      });
    }
  });

  it("brak fake'ów, gdy snap jest za wcześnie", () => {
    expect(planHardCount(1000, seq(0.99))).toEqual([]);
  });

  it("czasem zero fake'ów (rand=0)", () => {
    expect(planHardCount(6000, seq(0))).toEqual([]);
  });
});

describe("footballRoutine", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    jest.spyOn(Math, "random").mockReturnValue(0.99);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("bez hard countu: cisza i snap w czasie z ustawień", () => {
    jest.spyOn(settings, "getConfig").mockReturnValue({ ...settings.DEFAULT_CONFIG, pre_snap_time_limits: [3000, 3000], hardCount: false });
    const onGo = jest.fn();
    footballRoutine(onGo);
    jest.advanceTimersByTime(2999);
    expect(onGo).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onGo).toHaveBeenCalledTimes(1);
    expect(voice.shout).not.toHaveBeenCalled();
  });

  it("z hard countem: SET + fałszywe HUT przed snapem", () => {
    jest.spyOn(settings, "getConfig").mockReturnValue({ ...settings.DEFAULT_CONFIG, pre_snap_time_limits: [6000, 6000], hardCount: true });
    const onGo = jest.fn();
    footballRoutine(onGo);
    jest.advanceTimersByTime(5999);
    expect(onGo).not.toHaveBeenCalled();
    expect((voice.shout as jest.Mock).mock.calls[0][0]).toBe("Set!");
    expect((voice.shout as jest.Mock).mock.calls.length).toBeGreaterThan(1);
    jest.advanceTimersByTime(1);
    expect(onGo).toHaveBeenCalledTimes(1);
  });

  it("anulowanie zatrzymuje snap i głos", () => {
    jest.spyOn(settings, "getConfig").mockReturnValue({ ...settings.DEFAULT_CONFIG, pre_snap_time_limits: [6000, 6000], hardCount: true });
    const onGo = jest.fn();
    const cancel = footballRoutine(onGo);
    jest.advanceTimersByTime(1000);
    cancel();
    jest.advanceTimersByTime(10_000);
    expect(onGo).not.toHaveBeenCalled();
    expect(voice.stopVoice).toHaveBeenCalled();
  });
});
