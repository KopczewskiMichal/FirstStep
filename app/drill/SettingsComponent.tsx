"use client";
import { useEffect } from "react";
import { DEFAULT_CONFIG, LIMITS, updateConfig } from "./settings";
import { useConfig } from "./useConfig";
import { unlockAudio } from "./sprintDrillUtils";

interface Props {
  onClose: () => void;
}

interface SliderProps {
  label: string;
  hint?: string;
  display: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}

function Slider({ label, hint, display, value, min, max, step, onChange }: SliderProps) {
  return (
    <label className="block">
      <div className="flex justify-between items-baseline mb-1.5">
        <span className="text-sm text-zinc-200">{label}</span>
        <span className="text-sm text-orange-400 font-mono">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-orange-500"
      />
      {hint && <p className="text-[11px] text-zinc-500 mt-1">{hint}</p>}
    </label>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div>
      <p className="text-sm text-zinc-200 mb-1.5">{label}</p>
      <div className="flex bg-zinc-950 p-1 rounded-full border border-zinc-800" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <button
            key={v}
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={`flex-1 py-1.5 rounded-full text-[11px] font-black tracking-wider transition-colors ${
              value === v ? "bg-orange-600 text-white" : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-sm text-zinc-200">{label}</p>
        <p className="text-[11px] text-zinc-500 mt-0.5">{hint}</p>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`shrink-0 mt-0.5 w-11 h-6 rounded-full relative transition-colors ${checked ? "bg-orange-600" : "bg-zinc-700"}`}
      >
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${checked ? "translate-x-5" : ""}`} />
      </button>
    </div>
  );
}

const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export default function SettingsComponent({ onClose }: Props) {
  const config = useConfig();
  const [snapMin, snapMax] = config.pre_snap_time_limits;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      {/* klik obok zamyka */}
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} data-testid="settings-backdrop" />

      <section
        role="dialog"
        aria-label="Settings"
        className="fixed z-50 top-16 right-2 left-2 sm:left-auto sm:w-80 max-h-[calc(100dvh-5rem)] overflow-y-auto p-5 bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl"
      >
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-orange-400 font-bold uppercase tracking-wider text-xs">Settings</h3>
          <button onClick={onClose} aria-label="Close" className="text-zinc-400 hover:text-white text-lg leading-none">
            ✕
          </button>
        </div>

        <div className="space-y-6">
          <div className="space-y-5">
            <p className="text-[10px] uppercase tracking-widest text-zinc-500">Detection</p>
            <Slider
              label="First-step trigger"
              hint="Hip movement that counts as your first step. Lower = more sensitive."
              display={`${Math.round(config.treshold * 100)}%`}
              value={config.treshold}
              min={LIMITS.treshold.min}
              max={LIMITS.treshold.max}
              step={0.01}
              onChange={(v) => updateConfig({ treshold: v })}
            />
          </div>

          {config.mode === "DLINE" && (
            <div className="space-y-5">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500">D-line drill</p>
              <Segmented
                label="Drill"
                value={config.drillAuto ? "AUTO" : config.dlineDrill}
                options={[["AUTO", "AUTO"], ["SNAP", "GET-OFF"], ["READS", "BLOCK READS"]]}
                onChange={(v) => (v === "AUTO" ? updateConfig({ drillAuto: true }) : updateConfig({ drillAuto: false, dlineDrill: v }))}
              />
              {config.drillAuto && (
                <p className="text-[11px] text-zinc-500 -mt-2">
                  Picked from the camera: side-on = get-off, in front of you = block reads. Now:{" "}
                  <span className="text-orange-400">{config.dlineDrill === "READS" ? "block reads" : "get-off"}</span>
                </p>
              )}
              {config.dlineDrill === "SNAP" && (
                <Toggle
                  label="Hand strike check"
                  hint="After the snap: are your hands straight (airplane) or looping (helicopter), and not too high. Side-on camera."
                  checked={config.handCheck}
                  onChange={(v) => updateConfig({ handCheck: v })}
                />
              )}
              {(config.dlineDrill === "READS" || config.drillAuto) && (
                <>
                  <Segmented
                    label="Ball is on your"
                    value={config.ballSide}
                    options={[["LEFT", "LEFT"], ["RIGHT", "RIGHT"]]}
                    onChange={(v) => updateConfig({ ballSide: v })}
                  />
                  <p className="text-[11px] text-zinc-500 -mt-2">
                    Camera in front of you. On the snap the screen flashes blue = DOWN, red = REACH, yellow = BASE — step with the right foot, the right way.
                  </p>
                </>
              )}
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 pt-2">Snap count (random)</p>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-zinc-200">Hard count</p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Voice yells fake &quot;HUT!&quot; calls. Only the visual snap is live — move on the voice and it&apos;s offside.
                  </p>
                </div>
                <button
                  role="switch"
                  aria-checked={config.hardCount}
                  aria-label="Hard count"
                  onClick={() => {
                    unlockAudio();
                    updateConfig({ hardCount: !config.hardCount });
                  }}
                  className={`shrink-0 mt-0.5 w-11 h-6 rounded-full relative transition-colors ${config.hardCount ? "bg-orange-600" : "bg-zinc-700"}`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${config.hardCount ? "translate-x-5" : ""}`}
                  />
                </button>
              </div>
              <Slider
                label="Earliest snap"
                display={sec(snapMin)}
                value={snapMin}
                min={LIMITS.preSnap.min}
                max={10_000}
                step={250}
                onChange={(v) => updateConfig({ pre_snap_time_limits: [v, Math.max(v, snapMax)] })}
              />
              <Slider
                label="Latest snap"
                display={sec(snapMax)}
                value={snapMax}
                min={LIMITS.preSnap.min}
                max={LIMITS.preSnap.max}
                step={250}
                onChange={(v) => updateConfig({ pre_snap_time_limits: [Math.min(snapMin, v), v] })}
              />
            </div>
          )}

          <div className="space-y-5">
            <p className="text-[10px] uppercase tracking-widest text-zinc-500">Replay</p>
            <Slider
              label="Recording length"
              display={config.recordingDuration === 0 ? "Off" : sec(config.recordingDuration)}
              value={config.recordingDuration}
              min={LIMITS.recordingDuration.min}
              max={LIMITS.recordingDuration.max}
              step={500}
              onChange={(v) => updateConfig({ recordingDuration: Math.round(v) })}
            />
            <Slider
              label="Replay speed"
              display={`${config.playbackSpeed}×`}
              value={config.playbackSpeed}
              min={LIMITS.playbackSpeed.min}
              max={LIMITS.playbackSpeed.max}
              step={0.1}
              onChange={(v) => updateConfig({ playbackSpeed: Math.round(v * 10) / 10 })}
            />
          </div>
        </div>

        <button
          onClick={() => updateConfig({ ...DEFAULT_CONFIG, mode: config.mode })}
          className="mt-6 w-full py-2 bg-zinc-800 hover:bg-zinc-700 rounded text-xs text-zinc-300 border border-zinc-700 transition-colors"
        >
          Reset to defaults
        </button>
      </section>
    </>
  );
}
