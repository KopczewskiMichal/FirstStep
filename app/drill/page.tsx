"use client";

import { useEffect, useRef, useState, useCallback, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { PoseLandmarker, FilesetResolver, DrawingUtils, NormalizedLandmark } from "@mediapipe/tasks-vision";
import { DrillController, Phase, RepResult } from "./DrillController";
import SessionStatsComponent from "./SessionStatsComponent";
import { downloadCsv, historyStore } from "./history";
import { getMode, getRecordingDuration, initSettings, updateConfig } from "./settings";
import { useConfig } from "./useConfig";
import { unlockAudio } from "./sprintDrillUtils";
import { evaluateStance, StanceResult } from "./stanceCheck";
import { LandmarkSmoother } from "./oneEuro";
import { BLOCK_COLORS, BlockCall } from "./blockReads";
import DisplayVideoComponent from "./DisplayVideoComponent";
import HelpComponent from "./HelpComponent";
import SettingsComponent from "./SettingsComponent";
import StanceCheckComponent from "./StanceCheckComponent";

// Lokalne pliki (scripts/prepare-mediapipe.mjs), CDN jako fallback.
// Wersja CDN musi zgadzać się z @mediapipe/tasks-vision w package-lock.json.
const MEDIAPIPE_VERSION = "0.10.32";
const SOURCES = [
  { wasm: "/mediapipe/wasm", model: "/mediapipe/pose_landmarker_lite.task" },
  {
    wasm: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`,
    model: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
  },
];

async function createLandmarker(): Promise<PoseLandmarker> {
  let lastError: unknown;
  for (const src of SOURCES) {
    try {
      const vision = await FilesetResolver.forVisionTasks(src.wasm);
      return await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: src.model, delegate: "GPU" },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    } catch (e) {
      console.warn(`MediaPipe load failed from ${src.wasm}`, e);
      lastError = e;
    }
  }
  throw lastError;
}

const pickMimeType = () => {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
};

const noopSubscribe = () => () => {};

type Panel = "settings" | "help" | null;

export default function DrillPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playbackVideoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const landmarksRef = useRef<NormalizedLandmark[][] | null>(null); // surowe — do pomiaru reakcji
  const smoothLandmarksRef = useRef<NormalizedLandmark[][] | null>(null); // wygładzone — stance, SET, offside
  const aspectRef = useRef(4 / 3);
  const recordTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [modelReady, setModelReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isActive, setIsActive] = useState(true);
  const [playbackVideoUrl, setPlaybackUrl] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [stance, setStance] = useState<{ result: StanceResult | null; live: boolean }>({ result: null, live: true });

  const [drillPhase, setDrillPhase] = useState<Phase>("IDLE");
  const [blockCall, setBlockCall] = useState<BlockCall | null>(null);

  const config = useConfig();
  const reads = config.mode === "DLINE" && config.dlineDrill === "READS";
  const debug = useSyncExternalStore(
    noopSubscribe,
    () => new URLSearchParams(window.location.search).has("debug"),
    () => false
  );

  // ?debug=1 — zapis próbki pozy do strojenia STANCE_RULES na prawdziwych nagraniach
  const downloadPoseSample = () => {
    const landmarks = landmarksRef.current;
    const smooth = smoothLandmarksRef.current;
    const sample = {
      at: new Date().toISOString(),
      mode: config.mode,
      aspect: aspectRef.current,
      stance: evaluateStance(smooth ?? landmarks, config.mode, aspectRef.current),
      landmarks,
      smoothLandmarks: smooth,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(sample, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `pose-${config.mode}-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const history = useSyncExternalStore(historyStore.subscribe, historyStore.getSnapshot, historyStore.getServerSnapshot);
  const modeReps = useMemo(() => history.filter((r) => r.mode === config.mode), [history, config.mode]);

  // Telefon nie może się wygasić w trakcie treningu (Screen Wake Lock API).
  useEffect(() => {
    if (!isActive || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let released = false;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request("screen");
        if (released) lock.release().catch(() => {});
      } catch {
        // brak uprawnień / niski poziom baterii — trudno
      }
    };
    const onVisible = () => document.visibilityState === "visible" && acquire();
    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, [isActive]);

  // --- Model (raz) ---
  useEffect(() => {
    initSettings();
    let cancelled = false;

    (async () => {
      try {
        const instance = await createLandmarker();
        if (cancelled) {
          instance.close();
          return;
        }
        landmarkerRef.current = instance;
        setModelReady(true);
      } catch (e) {
        console.error(e);
        if (!cancelled) setError("Couldn't load the AI model. Check your connection and reload.");
      }
    })();

    return () => {
      cancelled = true;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  // iOS/Safari: dźwięk startu gra tylko po odblokowaniu gestem.
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // --- Kamera + pętla detekcji ---
  useEffect(() => {
    if (!isActive || !modelReady) return;

    let stream: MediaStream | null = null;
    let rafId = 0;
    let stopped = false;
    let lastVideoTime = -1;
    let ctx: CanvasRenderingContext2D | null = null;
    let drawer: DrawingUtils | null = null;
    const smoother = new LandmarkSmoother();

    const predictLoop = () => {
      if (stopped) return;
      rafId = requestAnimationFrame(predictLoop);

      const video = videoRef.current;
      const canvas = canvasRef.current;
      const landmarker = landmarkerRef.current;
      if (!video || !canvas || !landmarker || video.readyState < 2) return;

      // Kamera daje ~30 fps, RAF 60–120 Hz — liczymy tylko nowe klatki.
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;

      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        aspectRef.current = video.videoWidth / video.videoHeight;
        ctx = null;
      }
      if (!ctx) {
        ctx = canvas.getContext("2d");
        drawer = ctx ? new DrawingUtils(ctx) : null;
      }
      if (!ctx || !drawer) return;

      const ts = performance.now();
      const results = landmarker.detectForVideo(video, ts);

      // Canvas rysuje tylko szkielet — obraz pokazuje <video> pod spodem.
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (results.landmarks?.length) {
        landmarksRef.current = results.landmarks;
        const smooth = smoother.smooth(results.landmarks[0], ts);
        smoothLandmarksRef.current = [smooth];
        drawer.drawConnectors(smooth, PoseLandmarker.POSE_CONNECTIONS, { color: "#60a5fa", lineWidth: 3 });
        drawer.drawLandmarks(smooth, { radius: 2, color: "#f97316", lineWidth: 1 });
      } else {
        smoother.reset();
        smoothLandmarksRef.current = null;
        landmarksRef.current = null; // zawodnik wyszedł z kadru
      }
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 40 }, facingMode: "user" },
        });
      } catch (e) {
        console.error(e);
        setError("Camera access denied or unavailable. Allow the camera and press Start.");
        setIsActive(false);
        return;
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      setError(null);
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      video.onloadedmetadata = () => {
        video.play().catch(() => {});
        rafId = requestAnimationFrame(predictLoop);
      };
    })();

    const videoEl = videoRef.current;
    const canvasEl = canvasRef.current;

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
      if (videoEl) videoEl.srcObject = null;
      canvasEl?.getContext("2d")?.clearRect(0, 0, canvasEl.width, canvasEl.height);
      landmarksRef.current = null;
      smoothLandmarksRef.current = null;
    };
  }, [isActive, modelReady]);

  useEffect(() => () => {
    if (recordTimeoutRef.current) clearTimeout(recordTimeoutRef.current);
  }, []);

  // --- Nagrywanie ---
  const handleStartRecording = useCallback(() => {
    const durationMs = getRecordingDuration();
    const stream = videoRef.current?.srcObject as MediaStream | null;
    if (!stream || !stream.active || durationMs === 0) return;

    const mimeType = pickMimeType();
    if (mimeType === null) return; // brak MediaRecorder

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch (e) {
      console.error("MediaRecorder not supported:", e);
      return;
    }

    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      if (!chunks.length) return;
      const newUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
      setPlaybackUrl((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return newUrl;
      });
    };

    recorder.start();
    if (recordTimeoutRef.current) clearTimeout(recordTimeoutRef.current);
    recordTimeoutRef.current = setTimeout(() => {
      if (recorder.state !== "inactive") recorder.stop();
    }, durationMs);
  }, []);

  const startRecordingRef = useRef(handleStartRecording);

  const handleStance = useCallback((result: StanceResult | null, live: boolean) => {
    setStance({ result, live });
  }, []);

  const handleResult = useCallback((r: RepResult) => historyStore.add({ ...r, at: Date.now(), mode: getMode() }), []);

  const toggleSession = () => {
    unlockAudio();
    setStance({ result: null, live: true });
    setIsActive((a) => !a);
  };

  const iconBtn =
    "w-10 h-10 flex items-center justify-center rounded-full border transition-colors";

  return (
    <div className="flex flex-col h-dvh overflow-hidden bg-black text-white">
      {/* TOP BAR */}
      <header className="shrink-0 h-14 px-3 flex items-center justify-between border-b border-zinc-900 relative z-40">
        <Link href="/" className="font-black italic uppercase tracking-tighter text-lg">
          First<span className="text-blue-500">Step</span>
        </Link>

        <div className="flex bg-zinc-900 p-1 rounded-full border border-zinc-800" role="radiogroup" aria-label="Drill mode">
          {(["DLINE", "SPRINT"] as const).map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={config.mode === m}
              onClick={() => {
                unlockAudio();
                updateConfig({ mode: m });
              }}
              className={`px-3 sm:px-4 py-1.5 rounded-full text-[11px] font-black tracking-wider transition-colors ${
                config.mode === m ? "bg-orange-600 text-white" : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {m === "DLINE" ? "D-LINE" : "SPRINT"}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            aria-label="Help"
            aria-expanded={panel === "help"}
            onClick={() => setPanel((p) => (p === "help" ? null : "help"))}
            className={`${iconBtn} ${panel === "help" ? "bg-blue-600 border-blue-500 text-white" : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white"}`}
          >
            ?
          </button>
          <button
            aria-label="Settings"
            aria-expanded={panel === "settings"}
            onClick={() => setPanel((p) => (p === "settings" ? null : "settings"))}
            className={`${iconBtn} ${panel === "settings" ? "bg-orange-600 border-orange-500 text-white" : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white"}`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <line x1="4" y1="6" x2="20" y2="6" /><circle cx="9" cy="6" r="2" fill="currentColor" />
              <line x1="4" y1="12" x2="20" y2="12" /><circle cx="15" cy="12" r="2" fill="currentColor" />
              <line x1="4" y1="18" x2="20" y2="18" /><circle cx="7" cy="18" r="2" fill="currentColor" />
            </svg>
          </button>
        </div>
      </header>

      {panel === "settings" && <SettingsComponent onClose={() => setPanel(null)} />}
      {panel === "help" && <HelpComponent mode={config.mode} onClose={() => setPanel(null)} />}

      {/* VIDEO */}
      <main className="flex-1 min-h-0 w-full max-w-7xl mx-auto flex items-center justify-center p-3">
        <DisplayVideoComponent
          videoRef={videoRef}
          canvasRef={canvasRef}
          playbackVideoRef={playbackVideoRef}
          playbackVideoUrl={playbackVideoUrl}
          playbackSpeed={config.playbackSpeed}
          isActive={isActive}
          onClosePlayback={() =>
            setPlaybackUrl((prev) => {
              if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
              return null;
            })
          }
          overlay={
            isActive &&
            (reads ? (
              <div className="rounded-lg bg-black/70 px-3 py-2 font-mono text-[11px] text-zinc-300 max-w-[260px]">
                <p className="text-zinc-500 text-[10px] tracking-widest">
                  {config.drillAuto && "AUTO · "}BLOCK READS · BALL {config.ballSide}
                </p>
                <p>Camera in front of you, full body in frame.</p>
                <p className="mt-1">
                  <span style={{ color: BLOCK_COLORS.DOWN.bg }}>■</span> DOWN{" "}
                  <span style={{ color: BLOCK_COLORS.REACH.bg }}>■</span> REACH{" "}
                  <span style={{ color: BLOCK_COLORS.BASE.bg }}>■</span> BASE
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {config.mode === "DLINE" && config.drillAuto && (
                  <p className="inline-block rounded bg-black/70 px-2 py-0.5 font-mono text-[10px] tracking-widest text-zinc-400">
                    AUTO · SIDE CAMERA → GET-OFF
                  </p>
                )}
                <StanceCheckComponent result={stance.result} live={stance.live} mode={config.mode} />
              </div>
            ))
          }
          callout={
            isActive && drillPhase === "GO" && reads && blockCall
              ? { text: blockCall, bg: BLOCK_COLORS[blockCall].bg, color: BLOCK_COLORS[blockCall].text }
              : null
          }
          flash={isActive ? (drillPhase === "GO" ? "go" : drillPhase === "SET" ? "set" : null) : null}
        />
      </main>

      {/* CONTROLS */}
      <footer className="shrink-0 px-3 pb-4 pt-1 flex flex-col items-center gap-2">
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            onClick={toggleSession}
            disabled={!modelReady}
            className={`px-8 py-3 font-mono text-sm border transition-colors ${
              isActive ? "border-red-900 text-red-500 hover:bg-red-950" : "border-green-900 text-green-500 hover:bg-green-950"
            } disabled:opacity-20`}
          >
            {isActive ? "[ STOP_SESSION ]" : "[ START_SESSION ]"}
          </button>

          {isActive && modelReady && (
            <DrillController
              landmarksRef={landmarksRef}
              smoothLandmarksRef={smoothLandmarksRef}
              startRecordingCommandRef={startRecordingRef}
              aspectRef={aspectRef}
              onStance={handleStance}
              onPhaseChange={setDrillPhase}
              onResult={handleResult}
              onCall={setBlockCall}
            />
          )}
        </div>

        {debug && isActive && (
          <button onClick={downloadPoseSample} className="text-[11px] font-mono text-lime-300 underline">
            [debug] save pose sample (get into stance first, use a timer or a friend)
          </button>
        )}

        <SessionStatsComponent
          reps={modeReps}
          onClear={() => historyStore.clear(config.mode)}
          onExport={() => downloadCsv(history)}
        />

        {!modelReady && !error && <p className="animate-pulse text-xs text-zinc-600">Booting AI models...</p>}
        {error && <p className="text-xs text-red-400 text-center">{error}</p>}
      </footer>
    </div>
  );
}
