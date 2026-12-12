"use client";

import { ReactNode, useEffect } from "react";

interface Props {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  playbackVideoRef: React.RefObject<HTMLVideoElement | null>;
  playbackVideoUrl: string | null;
  playbackSpeed: number;
  isActive: boolean;
  onClosePlayback?: () => void;
  overlay?: ReactNode;
  /** obramowanie/błysk widoczny z daleka: set = żółty, go = zielony (snap) */
  flash?: "set" | "go" | null;
  /** pełnoekranowy kolor + duży napis (np. typ bloku w drillu READS) */
  callout?: { text: string; bg: string; color: string } | null;
}

export default function DisplayVideoComponent({
  videoRef,
  canvasRef,
  playbackVideoRef,
  playbackVideoUrl,
  playbackSpeed,
  isActive,
  onClosePlayback,
  overlay,
  flash,
  callout,
}: Props) {
  const hasPlayback = !!playbackVideoUrl;

  // Zmiana prędkości w ustawieniach działa od razu, bez nowego nagrania.
  useEffect(() => {
    if (playbackVideoRef.current) playbackVideoRef.current.playbackRate = playbackSpeed;
  }, [playbackSpeed, playbackVideoRef, playbackVideoUrl]);

  return (
    <div className="relative w-full max-h-full aspect-video bg-zinc-950 border border-zinc-800 rounded-lg overflow-hidden shadow-2xl">
      {hasPlayback && (
        <>
          <video
            ref={playbackVideoRef}
            key={playbackVideoUrl}
            src={playbackVideoUrl}
            autoPlay
            playsInline
            muted
            loop
            className="absolute inset-0 w-full h-full object-contain z-0 -scale-x-100"
            onLoadedMetadata={(e) => {
              e.currentTarget.playbackRate = playbackSpeed;
            }}
          />
          <div className="absolute top-3 right-3 z-30 flex items-center gap-2">
            <span className="px-2 py-1 rounded bg-black/70 text-[10px] font-mono tracking-widest text-zinc-300">
              REPLAY {playbackSpeed}×
            </span>
            {onClosePlayback && (
              <button
                onClick={onClosePlayback}
                aria-label="Close replay"
                className="w-7 h-7 rounded-full bg-black/70 text-zinc-300 hover:text-white text-sm"
              >
                ✕
              </button>
            )}
          </div>
        </>
      )}

      {/* KAMERA LIVE + SZKIELET (pełny ekran albo PiP w rogu podczas replaya) */}
      <div
        className={`overflow-hidden transition-all duration-500 ease-in-out ${
          hasPlayback
            ? "absolute bottom-3 right-3 w-40 sm:w-64 aspect-video z-20 rounded-xl border-2 border-zinc-700 shadow-2xl"
            : "absolute inset-0 w-full h-full z-10"
        }`}
      >
        {!isActive && (
          <div className="absolute inset-0 flex items-center justify-center z-20 bg-black/90">
            <p className="text-zinc-600 font-mono text-sm tracking-widest">CAMERA_OFF // NO_SIGNAL</p>
          </div>
        )}

        {/* Lustro robimy CSS-em (GPU), a nie kopiowaniem klatek na canvas */}
        <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-contain -scale-x-100" />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full object-contain pointer-events-none -scale-x-100"
        />
      </div>

      {flash && (
        <div
          aria-hidden
          className={`absolute inset-0 z-40 pointer-events-none transition-colors duration-75 ${
            flash === "go" ? "border-[12px] border-green-500 bg-green-500/25" : "border-4 border-yellow-500/70"
          }`}
        />
      )}

      {callout && (
        <div
          data-testid="callout"
          className="absolute inset-0 z-50 flex items-center justify-center pointer-events-none"
          style={{ backgroundColor: callout.bg }}
        >
          <span className="font-black italic tracking-tighter text-7xl sm:text-9xl" style={{ color: callout.color }}>
            {callout.text}
          </span>
        </div>
      )}

      {overlay && <div className="absolute top-3 left-3 z-30 pointer-events-none">{overlay}</div>}
    </div>
  );
}
