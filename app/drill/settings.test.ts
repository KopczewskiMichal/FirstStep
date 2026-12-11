import { __resetSettingsCache, DEFAULT_CONFIG, getConfig, getMode, initSettings, subscribeConfig, updateConfig } from "./settings";
import { randomSnapDelay } from "./footballDrillUtils";

describe("settings", () => {
  beforeEach(() => {
    localStorage.clear();
    __resetSettingsCache();
    jest.restoreAllMocks();
  });

  it("odczyt nie zapisuje do localStorage (był zapis przy każdym getConfig)", () => {
    initSettings();
    const setSpy = jest.spyOn(Storage.prototype, "setItem");
    const getSpy = jest.spyOn(Storage.prototype, "getItem");
    for (let i = 0; i < 100; i++) getMode();
    expect(setSpy).not.toHaveBeenCalled();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it("updateConfig zapisuje i powiadamia subskrybentów", () => {
    const listener = jest.fn();
    const unsub = subscribeConfig(listener);
    updateConfig({ mode: "SPRINT" });
    expect(getMode()).toBe("SPRINT");
    expect(JSON.parse(localStorage.getItem("drillSettings")!).mode).toBe("SPRINT");
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
  });

  it("odrzuca wartości spoza zakresu i uzupełnia brakujące pola", () => {
    localStorage.setItem("drillSettings", JSON.stringify({ treshold: 5, mode: "XXX" }));
    const c = getConfig();
    expect(c.treshold).toBe(DEFAULT_CONFIG.treshold);
    expect(c.mode).toBe(DEFAULT_CONFIG.mode);
    expect(c.pre_snap_time_limits).toEqual(DEFAULT_CONFIG.pre_snap_time_limits);
  });

  it("przeżywa zepsuty JSON", () => {
    localStorage.setItem("drillSettings", "{nope");
    jest.spyOn(console, "error").mockImplementation(() => {});
    expect(getConfig()).toEqual(DEFAULT_CONFIG);
  });
});

describe("randomSnapDelay", () => {
  it("mieści się w [min, max] (wcześniej mogło wyjść 0)", () => {
    expect(randomSnapDelay([2000, 7000], 0)).toBe(2000);
    expect(randomSnapDelay([2000, 7000], 1)).toBe(7000);
    expect(randomSnapDelay([2000, 7000], 0.5)).toBe(4500);
  });
});
