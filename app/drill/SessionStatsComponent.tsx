"use client";
import { RepResult } from "./DrillController";
import { recentHighCount } from "./handStrike";

interface Props {
  reps: RepResult[];
  onClear: () => void;
  onExport?: () => void;
}

export const summarize = (reps: RepResult[]) => {
  const times = reps.flatMap((r) => (r.kind === "ok" ? [r.ms] : []));
  return {
    count: reps.length,
    valid: times.length,
    best: times.length ? Math.min(...times) : null,
    avg: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    falseStarts: reps.filter((r) => r.kind === "falseStart").length,
    reads: (() => {
      const r = reps.flatMap((x) => (x.kind === "ok" && x.read ? [x.read.correct] : []));
      return r.length ? { total: r.length, correct: r.filter(Boolean).length } : null;
    })(),
    hands: (() => {
      const h = reps.flatMap((x) => (x.kind === "ok" && x.hands?.struck ? [x.hands] : []));
      if (!h.length) return null;
      return {
        total: h.length,
        airplane: h.filter((x) => x.style === "airplane").length,
        recentHigh: recentHighCount(h.map((x) => x.heightVerdict), 5),
        recentN: Math.min(5, h.length),
      };
    })(),
    avgGetOff: (() => {
      const g = reps.flatMap((r) => (r.kind === "ok" && r.getOffMs !== undefined ? [r.getOffMs] : []));
      return g.length ? Math.round(g.reduce((a, b) => a + b, 0) / g.length) : null;
    })(),
  };
};

export default function SessionStatsComponent({ reps, onClear, onExport }: Props) {
  if (!reps.length) return null;
  const s = summarize(reps);
  const last = reps.slice(-8);

  return (
    <div className="w-full max-w-xl flex flex-col items-center gap-1.5 font-mono text-xs">
      <div className="flex items-center gap-4 text-zinc-400">
        <span>
          REPS <b className="text-white">{s.count}</b>
        </span>
        <span>
          BEST <b className="text-blue-400">{s.best ?? "–"}</b>
          {s.best !== null && "ms"}
        </span>
        <span>
          AVG <b className="text-white">{s.avg ?? "–"}</b>
          {s.avg !== null && "ms"}
        </span>
        {s.reads && (
          <span>
            READS <b className="text-green-400">{s.reads.correct}/{s.reads.total}</b>
          </span>
        )}
        {s.hands && (
          <span>
            AIRPLANE <b className="text-green-400">{s.hands.airplane}/{s.hands.total}</b>
          </span>
        )}
        {s.hands && s.hands.recentHigh >= 2 && (
          <span className="text-yellow-400" title="Hands clearly above your shoulders on contact">
            HANDS HIGH {s.hands.recentHigh}/{s.hands.recentN}
          </span>
        )}
        {s.avgGetOff !== null && (
          <span>
            GET-OFF <b className="text-white">{s.avgGetOff}</b>ms
          </span>
        )}
        {s.falseStarts > 0 && (
          <span>
            FALSE <b className="text-red-400">{s.falseStarts}</b>
          </span>
        )}
        {onExport && (
          <button onClick={onExport} className="text-zinc-600 hover:text-zinc-300 underline" aria-label="Export CSV">
            csv
          </button>
        )}
        <button
          onClick={() => window.confirm("Clear rep history for this mode?") && onClear()}
          className="text-zinc-600 hover:text-zinc-300 underline"
          aria-label="Clear session"
        >
          clear
        </button>
      </div>
      <ol className="flex flex-wrap justify-center gap-1.5" aria-label="Last reps">
        {last.map((r, i) => (
          <li
            key={reps.length - last.length + i}
            className={`px-2 py-0.5 rounded border ${
              r.kind === "ok"
                ? r.ms === s.best
                  ? "border-blue-500 text-blue-300"
                  : "border-zinc-700 text-zinc-300"
                : "border-red-900 text-red-400"
            }`}
          >
            {r.kind === "ok" ? `${r.ms}` : r.kind === "falseStart" ? "FS" : "—"}
          </li>
        ))}
      </ol>
    </div>
  );
}
