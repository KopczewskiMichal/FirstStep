"use client";
import { useEffect } from "react";
import { DrillMode } from "./settings";

interface Props {
  mode: DrillMode;
  onClose: () => void;
}

export default function HelpComponent({ mode, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const steps: { title: string; body: string }[] = [
    { title: "Camera", body: "Place the phone at hip height, side-on to you, so your whole body (head to ankles) is in frame." },
    {
      title: "Start",
      body:
        mode === "DLINE"
          ? "Get into your 3-point stance — the drill starts automatically. Fire off on the visual snap (frame turns green). With Hard count on, ignore the voice — only the green flash is the snap."
          : "Get into your set position — after 3 beeps the start signal sounds. Turn sound ON.",
    },
    ...(mode === "DLINE"
      ? [{ title: "Block reads", body: "Drill is picked automatically from the camera (Settings → Drill → Auto): side-on = get-off, in front of you = block reads. On the snap the whole screen turns a color: blue = DOWN, red = REACH, yellow = BASE. Down = inside foot, step inside; reach = outside foot, step out; base = inside foot, power step forward." }]
      : []),
    { title: "Stance check", body: "The card in the top-left grades your stance live and freezes the grade at the moment you get set." },
    { title: "Next rep", body: "After your result, stand up and get set again to start the next rep." },
  ];

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} />
      <section
        role="dialog"
        aria-label="Help"
        className="fixed z-50 top-16 right-2 left-2 sm:left-auto sm:w-80 p-5 bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl text-sm"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-blue-400 font-bold uppercase tracking-wider text-xs">
            Quick setup · {mode === "DLINE" ? "D-line" : "Sprint"}
          </h3>
          <button onClick={onClose} aria-label="Close" className="text-zinc-400 hover:text-white text-lg leading-none">
            ✕
          </button>
        </div>
        <ol className="space-y-3 text-zinc-300">
          {steps.map((s, i) => (
            <li key={s.title}>
              <span className="text-white font-semibold">
                {i + 1}. {s.title}:
              </span>{" "}
              {s.body}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
