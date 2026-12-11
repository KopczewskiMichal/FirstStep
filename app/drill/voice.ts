// Głos (Web Speech API) do cadence w trybie D-line.
const hasSpeech = () => typeof window !== "undefined" && "speechSynthesis" in window;

let voice: SpeechSynthesisVoice | null | undefined;
const pickVoice = () => {
  if (voice !== undefined || !hasSpeech()) return voice ?? null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null; // jeszcze się ładują
  voice = voices.find((v) => /en[-_]US/i.test(v.lang) && /male|david|alex|fred/i.test(v.name)) ?? voices.find((v) => /^en/i.test(v.lang)) ?? null;
  return voice;
};

export const shout = (text: string) => {
  if (!hasSpeech()) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = 1.4;
  u.pitch = 0.7;
  u.volume = 1;
  const v = pickVoice();
  if (v) u.voice = v;
  window.speechSynthesis.cancel(); // nic nie może się kolejkować i spóźniać
  window.speechSynthesis.speak(u);
};

export const stopVoice = () => {
  if (hasSpeech()) window.speechSynthesis.cancel();
};

/** iOS: mowa działa dopiero po wywołaniu z gestu użytkownika. */
export const unlockVoice = () => {
  if (!hasSpeech()) return;
  const u = new SpeechSynthesisUtterance("");
  u.volume = 0;
  window.speechSynthesis.speak(u);
};
