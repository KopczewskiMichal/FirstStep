"use client";
import { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { useState, useEffect, useRef, useCallback } from "react";
import { DrillMode, getConfig, getMode, getTreshold, updateConfig } from "./settings";
import { classifyView, StableView } from "./cameraView";
import { footballRoutine, process_football_landmarks } from "./footballDrillUtils";
import { process_sprint_landmarks, sprintRoutine } from "./sprintDrillUtils";
import { evaluateStance, StanceResult } from "./stanceCheck";
import { HandStrikeResult, HandStrikeTracker } from "./handStrike";
import { BlockCall, classifyStep, EXPECTED_STEP, footMotion, judgeRead, pickBlock, READ_RULES, ReadVerdict, stepStarted } from "./blockReads";

export type Phase = "IDLE" | "SET" | "GO";

interface Props {
  /** surowe landmarki — do pomiaru reakcji (bez laga filtra) */
  landmarksRef: React.RefObject<NormalizedLandmark[][] | null>;
  /** wygładzone landmarki — stance, wejście w SET, offside (mniej fałszywych alarmów) */
  smoothLandmarksRef?: React.RefObject<NormalizedLandmark[][] | null>;
  startRecordingCommandRef: React.RefObject<() => void>;
  /** szerokość / wysokość klatki kamery (do kątów w stance checku) */
  aspectRef?: React.RefObject<number>;
  /** live = false gdy wynik jest "zamrożony" w momencie wejścia w SET */
  onStance?: (result: StanceResult | null, live: boolean) => void;
  onPhaseChange?: (phase: Phase) => void;
  /** wynik powtórzenia: czas reakcji w ms albo rodzaj nieudanej próby */
  onResult?: (r: RepResult) => void;
  /** READS: typ bloku pokazywany na snapie (null = schowaj) */
  onCall?: (call: BlockCall | null) => void;
}

export type RepResult = { kind: "ok"; ms: number; getOffMs?: number; stance?: number; angle?: number; read?: ReadVerdict; hands?: HandStrikeResult } | { kind: "falseStart" } | { kind: "noMovement" };

/** Rutyna dostaje callback startu i zwraca funkcję anulującą. */
export const DRILL_STRATEGIES: Record<DrillMode, (onGo: () => void) => (() => void) | void> = {
  DLINE: (onGo) => footballRoutine(onGo),
  SPRINT: (onGo) => sprintRoutine(onGo),
};

/** Czy aktywny jest drill czytania bloku (bezpieczne przy zamockowanym settings w testach). */
const readsActive = (mode: DrillMode) => mode === "DLINE" && getConfig?.()?.dlineDrill === "READS";

const handCheckActive = (mode: DrillMode) => mode === "DLINE" && getConfig?.()?.handCheck === true;

const STANCE_ENTER_DIFF = 0.1; // |kostka.y - nadgarstek.y| poniżej => zawodnik w stance
const STANCE_EXIT_DIFF = 0.2; // powyżej => wstał, można uzbroić kolejne powtórzenie
const GO_TIMEOUT_MS = 3000;
const STANCE_EVAL_INTERVAL_MS = 150;
const SET_SETTLE_MS = 400; // czas na ustabilizowanie się po zejściu do pozycji
export const GETOFF_ANGLE_GOOD_MAX = 25; // D-line: pierwszy krok nisko — biodra nie wyżej niż ~25°
const GETOFF_TORSO_FRACTION = 0.5; // get-off = czas od pierwszego ruchu do przejścia bioder o pół tułowia
const GETOFF_TIMEOUT_MS = 1500;
export const SPRINT_MIN_REACTION_MS = 100; // World Athletics: reakcja < 100 ms = falstart

/** Długość tułowia w jednostkach x (znormalizowanych), null gdy brak punktów. */
export const torsoLengthX = (lm: NormalizedLandmark[] | undefined, aspect: number): number | null => {
  const s1 = lm?.[11], s2 = lm?.[12], h1 = lm?.[23], h2 = lm?.[24];
  if (!s1 || !s2 || !h1 || !h2) return null;
  const dx = ((s1.x + s2.x) / 2 - (h1.x + h2.x) / 2) * aspect;
  const dy = (s1.y + s2.y) / 2 - (h1.y + h2.y) / 2;
  return Math.hypot(dx, dy) / aspect;
};

/** Środek bioder (znormalizowany), null gdy brak punktów. */
export const hipMid = (lm: NormalizedLandmark[] | undefined) => {
  const h1 = lm?.[23], h2 = lm?.[24];
  return h1 && h2 ? { x: (h1.x + h2.x) / 2, y: (h1.y + h2.y) / 2 } : null;
};

/**
 * Kąt wyjścia: o ile biodra poszły w górę względem drogi do przodu (stopnie).
 * 0° = idealnie płasko, duże wartości = "wyskakiwanie" w górę.
 */
export const getOffAngle = (riseY: number, travelX: number, aspect: number) =>
  Math.round((Math.atan2(riseY, Math.abs(travelX) * aspect) * 180) / Math.PI);

const HandsLine = ({ hands }: { hands: HandStrikeResult }) => {
  if (!hands.struck) return <p className="text-xs mt-0.5 text-zinc-500">hands: no strike detected</p>;
  const tips: string[] = [];
  if (hands.style === "helicopter") tips.push(hands.loop ? "no loop — punch straight" : "no wind-up — punch straight");
  if (hands.heightVerdict === "high") tips.push("strike lower — aim at the chest");
  const good = tips.length === 0;
  return (
    <p className={`text-xs mt-0.5 ${good ? "text-green-400" : "text-yellow-400"}`}>
      hands {good ? "✓ airplane" : `✗ ${tips.join(" · ")}`}
      {hands.heightVerdict === "slightlyHigh" && <span className="text-zinc-500"> · a touch high</span>}
      {hands.strikeMs !== null && <span className="text-zinc-500"> · {hands.strikeMs} ms</span>}
    </p>
  );
};

export const DrillController = ({ landmarksRef, smoothLandmarksRef, startRecordingCommandRef, aspectRef, onStance, onPhaseChange, onResult, onCall }: Props) => {
  const [phase, setPhaseState] = useState<Phase>("IDLE");
  const [reactionTime, setReactionTime] = useState<number | null>(null);
  const [getOffTime, setGetOffTime] = useState<number | null>(null);
  const [angle, setAngle] = useState<number | null>(null);
  const [readVerdict, setReadVerdict] = useState<ReadVerdict | null>(null);
  const [call, setCall] = useState<BlockCall | null>(null);
  const callRef = useRef<BlockCall | null>(null);
  const baseLm = useRef<NormalizedLandmark[] | null>(null);
  const onCallRef = useRef(onCall);
  const handTracker = useRef<HandStrikeTracker | null>(null);
  const viewDetector = useRef(new StableView());
  const pendingResult = useRef<Extract<RepResult, { kind: "ok" }> | null>(null);
  const [hands, setHands] = useState<HandStrikeResult | null>(null);
  const baseHipY = useRef<number | null>(null);
  const reactionRef = useRef<number | null>(null);
  const firstMoveAt = useRef(0);
  const getOffDist = useRef(0.1);
  const stanceScore = useRef<number | undefined>(undefined);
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
    onCallRef.current = onCall;
  });

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
    onPhaseRef.current?.(p);
  }, []);

  const resetDrill = useCallback(() => {
    callRef.current = null;
    onCallRef.current?.(null);
    cancelRoutine.current?.();
    cancelRoutine.current = null;
    baselineX.current = null;
    setPhase("IDLE");
  }, [setPhase]);

  const startDrill = useCallback(() => {
    const mode = getMode();
    setPhase("SET");
    setReactionTime(null);
    setGetOffTime(null);
    setAngle(null);
    setReadVerdict(null);
    setHands(null);
    pendingResult.current = null;
    handTracker.current = null;
    baseHipY.current = null;
    baseLm.current = null;
    callRef.current = null;
    setCall(null);
    onCallRef.current?.(null);
    reactionRef.current = null;
    setNoMovement(false);
    setFalseStart(false);
    baselineX.current = null;
    anchorX.current = null;
    setStartedAt.current = performance.now();

    // Zamrażamy ocenę stance'u z momentu wejścia w pozycję.
    const aspect = aspectRef?.current ?? 4 / 3;
    const lmNow = smoothLandmarksRef?.current ?? landmarksRef.current;
    const snap = evaluateStance(lmNow, mode, aspect);
    stanceScore.current = snap.visible ? Math.round((snap.passed / snap.total) * 100) : undefined;
    onStanceRef.current?.(snap, false);
    const torso = torsoLengthX(lmNow?.[0], aspect);
    getOffDist.current = torso ? torso * GETOFF_TORSO_FRACTION : getTreshold() * 1.5;

    cancelRoutine.current?.();
    cancelRoutine.current =
      DRILL_STRATEGIES[mode](() => {
        cancelRoutine.current = null;
        startTime.current = performance.now();
        if (handCheckActive(mode) && !readsActive(mode)) {
          const tracker = new HandStrikeTracker(aspectRef?.current ?? 4 / 3);
          handTracker.current = tracker.start(baseLm.current ?? undefined, startTime.current) ? tracker : null;
        }
        if (readsActive(mode)) {
          const c = pickBlock();
          callRef.current = c;
          setCall(c);
          onCallRef.current?.(c);
        }
        setPhase("GO");
        startRecordingCommandRef.current?.();
      }) || null;
  }, [landmarksRef, smoothLandmarksRef, aspectRef, startRecordingCommandRef, setPhase]);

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

      // Po sygnale liczymy na surowych danych (filtr dodaje ~1 klatkę laga), wcześniej na wygładzonych.
      const raw = landmarksRef.current;
      const landmarks = phaseRef.current === "GO" ? raw : smoothLandmarksRef?.current ?? raw;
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
          const aspect = aspectRef?.current ?? 4 / 3;
          onStanceRef.current?.(evaluateStance(landmarks, mode, aspect), true);

          // AUTO: kamera z boku => GET-OFF, z przodu => BLOCK READS (tylko między powtórzeniami)
          const cfg = getConfig?.();
          if (mode === "DLINE" && cfg?.drillAuto) {
            const view = viewDetector.current.push(classifyView(landmarks[0], aspect));
            const target = view === "FRONT" ? "READS" : view === "SIDE" ? "SNAP" : null;
            if (target && cfg.dlineDrill !== target) updateConfig({ dlineDrill: target });
          }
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
        baseHipY.current = hipMid(landmarks[0])?.y ?? null;
        baseLm.current = landmarks[0];
      } else if (phase === "GO" && callRef.current) {
        // BLOCK READS: start kroku = pierwsza stopa ruszyła; ocena po EVAL_DELAY_MS
        const motion = footMotion(baseLm.current ?? undefined, landmarks[0], getConfig().ballSide, aspectRef?.current ?? 4 / 3);
        if (reactionRef.current === null) {
          if (stepStarted(motion)) {
            reactionRef.current = Math.round(now - startTime.current);
            firstMoveAt.current = now;
            setReactionTime(reactionRef.current);
          } else if (now - startTime.current > GO_TIMEOUT_MS) {
            setNoMovement(true);
            onResultRef.current?.({ kind: "noMovement" });
            onCallRef.current?.(null);
            setPhase("IDLE");
          }
        } else if (now - firstMoveAt.current >= READ_RULES.EVAL_DELAY_MS) {
          const verdict = judgeRead(callRef.current, classifyStep(motion));
          setReadVerdict(verdict);
          onResultRef.current?.({ kind: "ok", ms: reactionRef.current, read: verdict });
          onCallRef.current?.(null);
          setPhase("IDLE");
        }
      } else if (phase === "GO") {
        handTracker.current?.add(landmarks[0], now);

        // get-off już zmierzony — czekamy jeszcze na uderzenie rękami
        if (pendingResult.current) {
          const tracker = handTracker.current;
          if (!tracker || tracker.isDone(now, firstMoveAt.current)) {
            const h = tracker?.result(firstMoveAt.current);
            setHands(h ?? null);
            onResultRef.current?.({ ...pendingResult.current, hands: h });
            pendingResult.current = null;
            setPhase("IDLE");
          }
          return;
        }

        const travel = baselineX.current === null ? 0 : Math.abs(hipX - baselineX.current);
        if (reactionRef.current === null) {
          if (travel > getTreshold()) {
            const ms = Math.round(now - startTime.current);
            if (mode === "SPRINT" && ms < SPRINT_MIN_REACTION_MS) {
              setFalseStart(true);
              onResultRef.current?.({ kind: "falseStart" });
              setPhase("IDLE");
              return;
            }
            reactionRef.current = ms;
            firstMoveAt.current = now;
            setReactionTime(reactionRef.current);
          } else if (now - startTime.current > GO_TIMEOUT_MS) {
            setNoMovement(true);
            onResultRef.current?.({ kind: "noMovement" });
            setPhase("IDLE");
          }
        } else if (travel >= getOffDist.current || now - firstMoveAt.current > GETOFF_TIMEOUT_MS) {
          const reached = travel >= getOffDist.current;
          const getOffMs = reached ? Math.round(now - firstMoveAt.current) : undefined;
          const hip = hipMid(landmarks[0]);
          const ang =
            reached && mode === "DLINE" && hip && baseHipY.current !== null
              ? getOffAngle(baseHipY.current - hip.y, travel, aspectRef?.current ?? 4 / 3)
              : undefined;
          setGetOffTime(getOffMs ?? null);
          setAngle(ang ?? null);
          const res = { kind: "ok" as const, ms: reactionRef.current, getOffMs, stance: stanceScore.current, angle: ang };
          if (handTracker.current) {
            pendingResult.current = res; // dokończymy po ocenie rąk
          } else {
            onResultRef.current?.(res);
            setPhase("IDLE");
          }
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
  }, [landmarksRef, smoothLandmarksRef, aspectRef, startDrill, resetDrill, setPhase]);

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
      {reactionTime !== null && (
        <p className="text-zinc-400 text-xs mt-1">
          reaction{getOffTime !== null && <> · get-off <b className="text-white">{getOffTime}</b> ms</>}
        </p>
      )}
      {hands && <HandsLine hands={hands} />}
      {phase === "GO" && call && <p className="text-white text-xl font-black tracking-widest">{call}</p>}
      {readVerdict && (
        <div className={`text-sm mt-1 ${readVerdict.correct ? "text-green-400" : "text-red-400"}`}>
          <p className="font-black">
            {readVerdict.correct ? "✓" : "✗"} {readVerdict.call} BLOCK
          </p>
          {!readVerdict.correct && (
            <p className="text-xs text-zinc-300">
              {EXPECTED_STEP[readVerdict.call].cue}
              <br />
              <span className="text-zinc-500">
                you: {readVerdict.foot ? `${readVerdict.foot} foot → ${readVerdict.dir}` : "no clear step"}
              </span>
            </p>
          )}
        </div>
      )}
      {angle !== null && (
        <p className={`text-xs mt-0.5 ${angle <= GETOFF_ANGLE_GOOD_MAX ? "text-green-400" : "text-yellow-400"}`}>
          first step {angle <= GETOFF_ANGLE_GOOD_MAX ? "low ✓" : "popped up — stay low"} ({angle}°)
        </p>
      )}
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
