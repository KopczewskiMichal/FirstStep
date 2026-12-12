import type { RepResult } from "./DrillController";
import type { DrillMode } from "./settings";

export type RepRecord = RepResult & { at: number; mode: DrillMode };

const KEY = "drillHistory";
export const HISTORY_LIMIT = 500;

const isRecord = (r: unknown): r is RepRecord => {
  if (!r || typeof r !== "object") return false;
  const o = r as Record<string, unknown>;
  const modeOk = o.mode === "DLINE" || o.mode === "SPRINT";
  if (typeof o.at !== "number" || !modeOk) return false;
  if (o.kind === "ok") return typeof o.ms === "number";  // getOffMs / stance opcjonalne
  return o.kind === "falseStart" || o.kind === "noMovement";
};

/** Czyta historię (raz, przy wejściu na stronę). */
export function loadHistory(): RepRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter(isRecord).slice(-HISTORY_LIMIT) : [];
  } catch {
    return [];
  }
}

/** Zapis tylko po zakończonym powtórzeniu — nigdy w pętli klatek. */
export function saveHistory(reps: RepRecord[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(reps.slice(-HISTORY_LIMIT)));
  } catch {
    // brak miejsca / tryb prywatny
  }
}

export function historyToCsv(reps: RepRecord[]): string {
  const rows = reps.map((r) =>
    [new Date(r.at).toISOString(), r.mode, r.kind, r.kind === "ok" ? r.ms : "", r.kind === "ok" ? r.getOffMs ?? "" : "", r.kind === "ok" ? r.stance ?? "" : "", r.kind === "ok" ? r.angle ?? "" : "", r.kind === "ok" && r.read ? r.read.call : "", r.kind === "ok" && r.read ? (r.read.correct ? 1 : 0) : "", r.kind === "ok" && r.hands?.struck ? r.hands.style : "", r.kind === "ok" && r.hands?.struck ? r.hands.heightVerdict : "", r.kind === "ok" && r.hands?.struck ? r.hands.strikeMs : ""].join(",")
  );
  return ["timestamp,mode,result,reaction_ms,getoff_ms,stance_pct,getoff_angle_deg,read_call,read_correct,hands_style,hands_height,strike_ms", ...rows].join("\n") + "\n";
}

export function downloadCsv(reps: RepRecord[]) {
  const url = URL.createObjectURL(new Blob([historyToCsv(reps)], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `firststep-reps-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- store dla useSyncExternalStore (jak settings) ---
let cache: RepRecord[] | null = null;
const listeners = new Set<() => void>();
const EMPTY: RepRecord[] = [];

export const historyStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  getSnapshot(): RepRecord[] {
    if (!cache) cache = loadHistory();
    return cache;
  },
  getServerSnapshot(): RepRecord[] {
    return EMPTY;
  },
  add(rec: RepRecord) {
    cache = [...historyStore.getSnapshot(), rec].slice(-HISTORY_LIMIT);
    saveHistory(cache);
    listeners.forEach((l) => l());
  },
  clear(mode?: RepRecord["mode"]) {
    cache = mode ? historyStore.getSnapshot().filter((r) => r.mode !== mode) : [];
    saveHistory(cache);
    listeners.forEach((l) => l());
  },
  /** tylko do testów */
  __reset() {
    cache = null;
  },
};
