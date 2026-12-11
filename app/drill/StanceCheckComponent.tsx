"use client";
import { DrillMode } from "./settings";
import { StanceResult } from "./stanceCheck";

interface Props {
  result: StanceResult | null;
  /** false = wynik zamrożony w momencie wejścia w pozycję */
  live: boolean;
  mode: DrillMode;
}

export default function StanceCheckComponent({ result, live, mode }: Props) {
  const title = mode === "DLINE" ? "D-LINE STANCE" : "SPRINT SET";

  if (!result) {
    return (
      <div className="rounded-lg bg-black/70 backdrop-blur-sm px-3 py-2 font-mono text-[11px] text-zinc-400">
        {title} · waiting for athlete
      </div>
    );
  }

  if (!result.visible) {
    return (
      <div className="rounded-lg bg-black/70 backdrop-blur-sm px-3 py-2 font-mono text-xs max-w-[260px]">
        <p className="text-zinc-500 text-[10px] tracking-widest">{title}</p>
        <p className="text-yellow-400">{result.message}</p>
      </div>
    );
  }

  const firstFix = result.checks.find((c) => !c.ok);

  return (
    <div
      className={`rounded-lg bg-black/75 backdrop-blur-sm px-3 py-2 font-mono max-w-[280px] border ${
        result.good ? "border-green-600" : "border-yellow-600/60"
      }`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-zinc-400 text-[10px] tracking-widest">
          {title}
          {!live && <span className="text-zinc-600"> · AT SET</span>}
        </p>
        <p className={`text-sm font-black ${result.good ? "text-green-400" : "text-yellow-400"}`}>
          {result.passed}/{result.total}
        </p>
      </div>

      {/* Najważniejsza poprawka dużym tekstem — czytelna z kilku metrów */}
      <p className={`text-base sm:text-lg font-black leading-tight mt-1 ${result.good ? "text-green-400" : "text-yellow-300"}`}>
        {result.good ? "STANCE LOOKS GOOD ✓" : firstFix?.tip}
      </p>

      <ul className="mt-2 space-y-0.5 text-[11px]">
        {result.checks.map((c) => (
          <li key={c.id} className="flex justify-between gap-3">
            <span className={c.ok ? "text-zinc-300" : "text-yellow-400"}>
              {c.ok ? "✓" : "✗"} {c.label}
            </span>
            <span className="text-zinc-500">{c.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
