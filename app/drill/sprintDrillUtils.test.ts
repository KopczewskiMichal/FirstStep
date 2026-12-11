import { randomGunTime, SPRINT_SEQUENCE, sprintRoutine } from "./sprintDrillUtils";

describe("sprintRoutine", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("strzał w losowym oknie po piknięciach", () => {
    expect(randomGunTime(0)).toBe(SPRINT_SEQUENCE.GUN_MIN);
    expect(randomGunTime(1)).toBe(SPRINT_SEQUENCE.GUN_MAX);
    expect(randomGunTime(0)).toBeGreaterThan(Math.max(...SPRINT_SEQUENCE.BEEPS));
  });

  it("odpala onGo w zaplanowanym czasie i daje się anulować", () => {
    jest.spyOn(Math, "random").mockReturnValue(0.5);
    const onGo = jest.fn();
    sprintRoutine(onGo);
    jest.advanceTimersByTime(randomGunTime(0.5) - 1);
    expect(onGo).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onGo).toHaveBeenCalledTimes(1);

    const onGo2 = jest.fn();
    const cancel = sprintRoutine(onGo2);
    cancel();
    jest.advanceTimersByTime(10_000);
    expect(onGo2).not.toHaveBeenCalled();
  });
});
