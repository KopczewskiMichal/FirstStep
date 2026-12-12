export type DrillMode = "DLINE" | "SPRINT";
export type DlineDrill = "SNAP" | "READS";
export type BallSide = "LEFT" | "RIGHT";

export interface Config {
  treshold: number; // hip movement (fraction of frame width) that counts as "first step"
  recordingDuration: number; // 0 -> brak nagrywania
  playbackSpeed: number;
  mode: DrillMode;
  pre_snap_time_limits: [number, number];
  hardCount: boolean; // D-line: fałszywe "HUT!" głosem przed wizualnym snapem
  dlineDrill: DlineDrill; // SNAP = klasyczny start, READS = czytanie bloku (kamera z przodu)
  ballSide: BallSide; // READS: po której stronie zawodnika jest piłka
  drillAuto: boolean; // D-line: GET-OFF / BLOCK READS wybierane automatycznie po ustawieniu kamery
  handCheck: boolean; // D-line get-off: ocena uderzenia rękami (wysokość, airplane vs helikopter)
}

const STORAGE_KEY = "drillSettings";

export const DEFAULT_CONFIG: Config = {
  treshold: 0.05,
  recordingDuration: 3000,
  playbackSpeed: 0.5,
  mode: "DLINE",
  pre_snap_time_limits: [2000, 7000],
  hardCount: false,
  dlineDrill: "SNAP",
  ballSide: "LEFT",
  handCheck: true,
  drillAuto: true,
};

export const LIMITS = {
  treshold: { min: 0.01, max: 0.3 },
  recordingDuration: { min: 0, max: 10_000 },
  playbackSpeed: { min: 0.1, max: 2.0 },
  preSnap: { min: 500, max: 15_000 },
} as const;

// Config trzymamy w pamięci — localStorage czytamy raz, zapisujemy tylko przy zmianie.
// Wcześniej getConfig() robił getItem + JSON.parse + setItem przy KAŻDYM wywołaniu,
// a DrillController wołał go co klatkę.
let cache: Config | null = null;
const listeners = new Set<() => void>();

const hasStorage = () => typeof window !== "undefined" && typeof window.localStorage !== "undefined";

const sanitize = (raw: Partial<Config>): Config => {
  const c = { ...DEFAULT_CONFIG, ...raw };
  const inRange = (v: unknown, min: number, max: number) => typeof v === "number" && v >= min && v <= max;

  const [min, max] = Array.isArray(c.pre_snap_time_limits) ? c.pre_snap_time_limits : DEFAULT_CONFIG.pre_snap_time_limits;
  const preSnapOk = inRange(min, LIMITS.preSnap.min, LIMITS.preSnap.max) && inRange(max, LIMITS.preSnap.min, LIMITS.preSnap.max) && min <= max;

  return {
    treshold: inRange(c.treshold, LIMITS.treshold.min, LIMITS.treshold.max) ? c.treshold : DEFAULT_CONFIG.treshold,
    recordingDuration: inRange(c.recordingDuration, LIMITS.recordingDuration.min, LIMITS.recordingDuration.max) ? c.recordingDuration : DEFAULT_CONFIG.recordingDuration,
    playbackSpeed: inRange(c.playbackSpeed, LIMITS.playbackSpeed.min, LIMITS.playbackSpeed.max) ? c.playbackSpeed : DEFAULT_CONFIG.playbackSpeed,
    mode: c.mode === "DLINE" || c.mode === "SPRINT" ? c.mode : DEFAULT_CONFIG.mode,
    pre_snap_time_limits: preSnapOk ? [min, max] : DEFAULT_CONFIG.pre_snap_time_limits,
    hardCount: typeof c.hardCount === "boolean" ? c.hardCount : DEFAULT_CONFIG.hardCount,
    dlineDrill: c.dlineDrill === "SNAP" || c.dlineDrill === "READS" ? c.dlineDrill : DEFAULT_CONFIG.dlineDrill,
    ballSide: c.ballSide === "LEFT" || c.ballSide === "RIGHT" ? c.ballSide : DEFAULT_CONFIG.ballSide,
    drillAuto: typeof c.drillAuto === "boolean" ? c.drillAuto : DEFAULT_CONFIG.drillAuto,
    handCheck: typeof c.handCheck === "boolean" ? c.handCheck : DEFAULT_CONFIG.handCheck,
  };
};

const load = (): Config => {
  if (!hasStorage()) return DEFAULT_CONFIG;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? sanitize(JSON.parse(saved)) : DEFAULT_CONFIG;
  } catch (error) {
    console.error("Error parsing saved settings:", error);
    return DEFAULT_CONFIG;
  }
};

const persist = (config: Config) => {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // tryb prywatny / brak miejsca — ustawienia działają w pamięci
  }
};

export const initSettings = () => {
  cache = load();
  persist(cache);
  return cache;
};

export const getConfig = (): Config => {
  if (!cache) cache = load();
  return cache;
};

export const getTreshold = () => getConfig().treshold;
export const getRecordingDuration = () => getConfig().recordingDuration;
export const getPlaybackSpeed = () => getConfig().playbackSpeed;
export const getMode = () => getConfig().mode;
export const getPreSnapTimeLimits = () => getConfig().pre_snap_time_limits;

export const updateConfig = (changes: Partial<Config>) => {
  cache = sanitize({ ...getConfig(), ...changes });
  persist(cache);
  listeners.forEach((l) => l());
};

export const subscribeConfig = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Tylko do testów. */
export const __resetSettingsCache = () => {
  cache = null;
};
