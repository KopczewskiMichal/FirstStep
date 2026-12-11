// Kopiuje wasm MediaPipe z node_modules do public/ i pobiera model pozy.
// Dzięki temu apka nie zależy od CDN, a wersja wasm zawsze zgadza się z paczką.
// Błąd pobrania modelu nie wywala buildu — strona ma fallback na CDN.
import { cp, mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "mediapipe");
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";
const modelPath = join(out, "pose_landmarker_lite.task");

const exists = async (p) => stat(p).then(() => true, () => false);

await mkdir(out, { recursive: true });
await cp(join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm"), join(out, "wasm"), { recursive: true });
console.log("[mediapipe] wasm copied");

if (await exists(modelPath)) {
  console.log("[mediapipe] model already present");
} else {
  try {
    const res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await writeFile(modelPath, Buffer.from(await res.arrayBuffer()));
    console.log("[mediapipe] model downloaded");
  } catch (e) {
    console.warn(`[mediapipe] model download failed (${e.message}) — app will fall back to CDN`);
  }
}
