import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm";

// Open ONNX export of Tarteel AI's Quran-fine-tuned Whisper Base.
// Apache-2.0. Model card: https://huggingface.co/Rayen0/whisper-base-ar-quran-onnx
const MODEL_ID = "Rayen0/whisper-base-ar-quran-onnx";
let transcriber = null;
let loading = null;
let queue = Promise.resolve();

env.useBrowserCache = true;
env.useWasmCache = true;
env.allowRemoteModels = true;
if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.numThreads = 1;

function reportProgress(progress) {
  self.postMessage({
    type: "progress",
    progress: {
      status: progress.status || "",
      file: progress.file || "",
      progress: Number.isFinite(progress.progress) ? progress.progress : null,
      loaded: Number.isFinite(progress.loaded) ? progress.loaded : null,
      total: Number.isFinite(progress.total) ? progress.total : null
    }
  });
}

async function loadModel() {
  if (transcriber) return transcriber;
  if (!loading) {
    loading = pipeline("automatic-speech-recognition", MODEL_ID, {
      dtype: "q8",
      progress_callback: reportProgress
    }).then(instance => {
      transcriber = instance;
      self.postMessage({ type: "ready" });
      return instance;
    }).catch(error => {
      loading = null;
      self.postMessage({ type: "init-error", message: error?.message || String(error) });
      throw error;
    });
  }
  return loading;
}

self.onmessage = event => {
  const data = event.data || {};
  if (data.type === "init") {
    loadModel().catch(() => {});
    return;
  }
  if (data.type === "transcribe") {
    queue = queue.then(async () => {
      try {
        const model = await loadModel();
        const audio = new Float32Array(data.audio);
        const result = await model(audio, { language: "arabic", task: "transcribe" });
        self.postMessage({ type: "transcript", id: data.id, text: String(result?.text || "").trim() });
      } catch (error) {
        self.postMessage({ type: "transcribe-error", id: data.id, message: error?.message || String(error) });
      }
    });
  }
};
