"use client";
import { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { useState, useEffect, useRef, useCallback } from "react";
import { DrillMode, getMode, getTreshold } from "./settings";
import { footballRoutine, process_football_landmarks } from "./footballDrillUtils";
import { process_sprint_landmarks, sprintRoutine } from "./sprintDrillUtils";
import { evaluateStance, StanceResult } from "./stanceCheck";

export type Phase = "IDLE" | "SET" | "GO";

interface Props {
  landmarksRef: React.RefObject<NormalizedLandmark[][] | null>;
  startRecordingCommandRef: React.RefObject<() => void>;
  /** szerokość / wysokość klatki kamery (do kątów w stance checku) */
  aspectRef?: React.RefObject<number>;
  /** live = false gdy wynik jest "zamrożony" w momencie wejścia w SET */
  onStance?: (result: StanceResult | null, live: boolean) => void;
  onPhaseChange?: (phase: Phase) => void;
  /** wynik powtórzenia: czas reakcji w ms albo rodzaj nieudanej próby */
  onResult?: (r: RepResult) => void;
}

export type RepResult = { kind: "ok"; ms: number } | { kind: "falseStart" } | { kind: "noMovement" };

/** Rutyna dostaje callback startu i zwraca funkcję anulującą. */
export const DRILL_STRATEGIES: Record<DrillMode, (onGo: () => void) => (() => void) | void> = {
  DLINE: (onGo) => footballRoutine(onGo),
  SPRINT: (onGo) => sprintRoutine(onGo),
};

const STANCE_ENTER_DIFF = 0.1; // |kostka.y - nadgarstek.y| poniżej => zawodnik w stance
const STANCE_EXIT_DIFF = 0.2; // powyżej => wstał, można uzbroić kolejne powtórzenie
const GO_TIMEOUT_MS = 3000;
const STANCE_EVAL_INTERVAL_MS = 150;
const SET_SETTLE_MS = 400; // czas na ustabilizowanie się po zejściu do pozycji

export const DrillController = ({ landmarksRef, startRecordingCommandRef, aspectRef, onStance, onPhaseChange, onResult }: Props) => {
  const [phase, setPhaseState] = useState<Phase>("IDLE");
  const [reactionTime, setReactionTime] = useState<number | null>(null);
  const [noMovement, setNoMovement] = useState(false);
  const [falseStart, setFalseStart] = useState(false);
  const setStartedAt = useRef(0);
  const anchorX = useRef<number | null>(null);

  const phaseRef = useRef<Phase>("IDLE");
  const armedRef = useRef(true);
  const baselineX = useRef<number | null>(null);
  const startTime = useRef(0);
  const cancelRoutine = useRef<(() => void) | null>(null);
  const modeRef = useRef<DrillMode | null>(null);
  const [mode, setModeState] = useState<DrillMode>("DLINE");
  const lastStanceEval = useRef(0);
  const onStanceRef = useRef(onStance);
  const onPhaseRef = useRef(onPhaseChange);
  const onResultRef = useRef(onResult);

  useEffect(() => {
    onStanceRef.current = onStance;
    onPhaseRef.current = onPhaseChange;
    onResultRef.current = onResult;
  });

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
    onPhaseRef.current?.(p);
  }, []);

  const resetDrill = useCallback(() => {
    cancelRoutine.current?.();
    cancelRoutine.current = null;
    baselineX.current = null;
    setPhase("IDLE");
  }, [setPhase]);

  const startDrill = useCallback(() => {
    const mode = getMode();
    setPhase("SET");
    setReactionTime(null);
    setNoMovement(false);
    setFalseStart(false);
    baselineX.current = null;
    anchorX.current = null;
    setStartedAt.current = performance.now();

    // Zamrażamy ocenę stance'u z momentu wejścia w pozycję.
    onStanceRef.current?.(evaluateStance(landmarksRef.current, mode, aspectRef?.current ?? 4 / 3), false);

    cancelRoutine.current?.();
    cancelRoutine.current =
      DRILL_STRATEGIES[mode](() => {
        cancelRoutine.current = null;
        startTime.current = performance.now();
        setPhase("GO");
        startRecordingCommandRef.current?.();
      }) || null;
  }, [landmarksRef, aspectRef, startRecordingCommandRef, setPhase]);

  useEffect(() => {
    let rafId = 0;

    const loop = () => {
      rafId = requestAnimationFrame(loop);

      const mode = getMode(); // z cache w pamięci — tanie
      if (modeRef.current !== null && modeRef.current !== mode && phaseRef.current !== "IDLE") {
        resetDrill(); // zmiana trybu w trakcie powtórzenia
      }
      if (modeRef.current !== mode) setModeState(mode);
      modeRef.current = mode;

      const landmarks = landmarksRef.current;
      if (!landmarks || !landmarks[0]) return;

      let hipX: number, groundWristY: number, ankleY: number;
      try {
        ({ hipX, groundWristY, ankleY } =
          mode === "SPRINT" ? process_sprint_landmarks(landmarks) : process_football_landmarks(landmarks));
      } catch {
        return; // niekompletne landmarki
      }

      const now = performance.now();
      const phase = phaseRef.current;
      const ankleWristYDiff = Math.abs(ankleY - groundWristY);

      if (phase === "IDLE") {
        if (!armedRef.current && ankleWristYDiff > STANCE_EXIT_DIFF) armedRef.current = true;

        if (armedRef.current && now - lastStanceEval.current > STANCE_EVAL_INTERVAL_MS) {
          lastStanceEval.current = now;
          onStanceRef.current?.(evaluateStance(landmarks, mode, aspectRef?.current ?? 4 / 3), true);
        }

        if (armedRef.current && ankleWristYDiff < STANCE_ENTER_DIFF) {
          armedRef.current = false;
          startDrill();
        }
      } else if (phase === "SET") {
        if (now - setStartedAt.current < SET_SETTLE_MS || anchorX.current === null) {
          anchorX.current = hipX; // jeszcze się ustawia
        } else if (Math.abs(hipX - anchorX.current) > getTreshold()) {
          // ruch przed sygnałem = falstart / offside
          cancelRoutine.current?.();
          cancelRoutine.current = null;
          setFalseStart(true);
          onResultRef.current?.({ kind: "falseStart" });
          setPhase("IDLE");
          return;
        }
        baselineX.current = hipX;
      } else if (phase === "GO") {
        if (baselineX.current !== null && Math.abs(hipX - baselineX.current) > getTreshold()) {
          const ms = Math.round(now - startTime.current);
          setReactionTime(ms);
          onResultRef.current?.({ kind: "ok", ms });
          setPhase("IDLE");
        } else if (now - startTime.current > GO_TIMEOUT_MS) {
          setNoMovement(true);
          onResultRef.current?.({ kind: "noMovement" });
          setPhase("IDLE");
        }
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      cancelRoutine.current?.();
      cancelRoutine.current = null;
      onPhaseRef.current?.("IDLE");
    };
  }, [landmarksRef, aspectRef, startDrill, resetDrill, setPhase]);

  const setWord = mode === "SPRINT" ? "SET" : "DOWN!";
  const goWord = mode === "SPRINT" ? "GO!" : "HUT!";

  return (
    <div
      className={`px-6 py-3 rounded-xl border-2 transition-colors min-w-[220px] text-center font-mono ${
        phase === "GO" ? "border-green-500 bg-green-900/20" : phase === "SET" ? "border-yellow-500 bg-yellow-900/20" : "border-zinc-800"
      }`}
    >
      {phase === "IDLE" && reactionTime === null && !noMovement && !falseStart && (
        <p className="text-zinc-400 text-sm">Get into your stance to start</p>
      )}
      {phase === "SET" && <p className="text-yellow-400 text-2xl font-black">{setWord}</p>}
      {phase === "GO" && <p className="text-green-400 text-2xl font-black">{goWord}</p>}
      {reactionTime !== null && <p className="text-blue-400 text-5xl font-black">{reactionTime}ms</p>}
      {noMovement && <p className="text-red-400 text-sm">No first step detected</p>}
      {falseStart && <p className="text-red-500 text-3xl font-black">{mode === "SPRINT" ? "FALSE START" : "OFFSIDE"}</p>}
      {phase === "IDLE" && (reactionTime !== null || noMovement || falseStart) && (
        <p className="text-zinc-500 text-xs mt-1">Stand up, then get set again</p>
      )}
      {phase === "IDLE" && process.env.NODE_ENV === "development" && (
        <button className="text-lime-200 text-xs mt-2" onClick={startDrill}>
          Mock Start Drill
        </button>
      )}
    </div>
  );
};
