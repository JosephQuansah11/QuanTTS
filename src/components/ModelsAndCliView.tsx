import { Check, Copy, Cpu, HardDrive, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { STT_MODELS, TTS_ENGINES } from '../constants/models';
import type { ComputeDevice, SttModelId, TtsEngineId } from '../types/speech';
import { formatBytes } from '../utils/audio';

interface ModelsViewProps {
  mode: 'models' | 'cli';
  device: ComputeDevice;
  webGpuSupported: boolean;
  onDeviceChange: (d: ComputeDevice) => void;
  loadedTts: Partial<Record<TtsEngineId, boolean>>;
  loadedStt: Partial<Record<SttModelId, boolean>>;
  onPreloadTts: (engine: TtsEngineId) => Promise<void>;
  onPreloadStt: (modelId: SttModelId) => Promise<void>;
}

interface CacheSummary {
  cacheNames: string[];
  entryCount: number;
  totalBytes: number;
}

const PYTHON_CLI_SNIPPET = `# 1. Install 100% open-source local Coqui TTS and OpenAI Whisper
pip install TTS openai-whisper soundfile

# 2. Local Text-to-Speech using Coqui TTS (XTTS-v2 or VITS)
python3 - << 'EOF'
from TTS.api import TTS

tts = TTS(model_name="tts_models/en/ljspeech/vits", progress_bar=True)
tts.tts_to_file(
    text="Hello from local open-source Coqui TTS without any cloud APIs.",
    file_path="coqui_output.wav"
)
print("Saved coqui_output.wav")
EOF

# 3. Local Speech-to-Text using OpenAI Whisper
python3 - << 'EOF'
import whisper

model = whisper.load_model("base.en")
result = model.transcribe("coqui_output.wav")
print("Transcript:", result["text"])
for seg in result["segments"]:
    print(f"[{seg['start']:.2f}s -> {seg['end']:.2f}s] {seg['text']}")
EOF`;

const FASTER_WHISPER_SNIPPET = `# Optional: High-speed CTranslate2 Whisper + Coqui XTTS-v2
pip install faster-whisper coqui-tts

python3 - << 'EOF'
from faster_whisper import WhisperModel

model = WhisperModel("small.en", device="cpu", compute_type="int8")
segments, info = model.transcribe("audio.wav", beam_size=5)
print(f"Detected {info.language} ({info.language_probability:.2%})")
for segment in segments:
    print(f"[{segment.start:.2f}s -> {segment.end:.2f}s] {segment.text}")
EOF`;

export function ModelsAndCliView({
  mode,
  device,
  webGpuSupported,
  onDeviceChange,
  loadedTts,
  loadedStt,
  onPreloadTts,
  onPreloadStt,
}: ModelsViewProps) {
  const [cacheSummary, setCacheSummary] = useState<CacheSummary>({
    cacheNames: [],
    entryCount: 0,
    totalBytes: 0,
  });
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [copiedBlock, setCopiedBlock] = useState<string | null>(null);

  const inspectCaches = useCallback(async () => {
    if (!('caches' in window)) return;
    try {
      const names = await caches.keys();
      const modelCaches = names.filter(
        (n) => n.includes('transformers') || n.includes('kokoro')
      );
      let entryCount = 0;
      let totalBytes = 0;

      for (const name of modelCaches) {
        const cache = await caches.open(name);
        const reqs = await cache.keys();
        entryCount += reqs.length;
        for (const req of reqs) {
          const res = await cache.match(req);
          const len = res?.headers.get('content-length');
          if (len) totalBytes += parseInt(len, 10) || 0;
        }
      }
      setCacheSummary({ cacheNames: modelCaches, entryCount, totalBytes });
    } catch {
      // Cache inspection blocked or unavailable
    }
  }, []);

  useEffect(() => {
    if (mode === 'models') {
      inspectCaches();
    }
  }, [mode, inspectCaches, loadedTts, loadedStt]);

  const handleClearCache = async () => {
    if (!('caches' in window)) return;
    setClearing(true);
    try {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.includes('transformers') || n.includes('kokoro'))
          .map((n) => caches.delete(n))
      );
      await inspectCaches();
    } finally {
      setClearing(false);
    }
  };

  const handleCopy = async (id: string, content: string) => {
    await navigator.clipboard.writeText(content);
    setCopiedBlock(id);
    setTimeout(() => setCopiedBlock(null), 1800);
  };

  if (mode === 'cli') {
    return (
      <div className="space-y-6">
        <div className="border border-slate-200 bg-white rounded-xl p-6">
          <div className="pb-4 border-b border-slate-100">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Desktop Python Stack (Coqui TTS & Whisper)
            </h1>
            <p className="text-sm text-slate-600 mt-1 max-w-3xl">
              VoxLocal runs quantized ONNX neural weights directly in your browser. If you also want to run full-precision Coqui TTS and OpenAI Whisper locally in Python on macOS, Linux, or Windows, use the scripts below.
            </p>
          </div>

          <div className="mt-5 space-y-6">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Coqui VITS + OpenAI Whisper Roundtrip
                </h2>
                <button
                  type="button"
                  onClick={() => handleCopy('coqui', PYTHON_CLI_SNIPPET)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  {copiedBlock === 'coqui' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedBlock === 'coqui' ? 'Copied' : 'Copy Script'}</span>
                </button>
              </div>
              <pre className="p-4 bg-slate-900 text-slate-100 text-xs font-mono leading-relaxed rounded-lg overflow-x-auto">
                <code>{PYTHON_CLI_SNIPPET}</code>
              </pre>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Faster-Whisper (int8 CPU / CUDA)
                </h2>
                <button
                  type="button"
                  onClick={() => handleCopy('faster', FASTER_WHISPER_SNIPPET)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  {copiedBlock === 'faster' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedBlock === 'faster' ? 'Copied' : 'Copy Script'}</span>
                </button>
              </div>
              <pre className="p-4 bg-slate-900 text-slate-100 text-xs font-mono leading-relaxed rounded-lg overflow-x-auto">
                <code>{FASTER_WHISPER_SNIPPET}</code>
              </pre>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Compute Backend & Browser Cache Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-4 h-4 text-slate-700" />
            <h2 className="text-base font-semibold text-slate-900">Local Compute Backend</h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Inference runs inside a dedicated Web Worker using ONNX Runtime Web. WASM SIMD works reliably across every browser; WebGPU accelerates larger Whisper and Kokoro graphs when hardware adapters are present.
          </p>

          <div className="flex items-center bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => onDeviceChange('wasm')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                device === 'wasm'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              WebAssembly (q8 Universal)
            </button>
            <button
              type="button"
              disabled={!webGpuSupported}
              onClick={() => onDeviceChange('webgpu')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                device === 'webgpu'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {webGpuSupported ? 'WebGPU (Hardware)' : 'WebGPU (Unavailable)'}
            </button>
          </div>
        </div>

        <div className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <HardDrive className="w-4 h-4 text-slate-700" />
              <h2 className="text-base font-semibold text-slate-900">Browser Weight Cache</h2>
            </div>
            <button
              type="button"
              onClick={handleClearCache}
              disabled={clearing || cacheSummary.entryCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{clearing ? 'Clearing...' : 'Clear Cache'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-1">
            <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-lg">
              <div className="text-xs text-slate-500">Cached Artifacts</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {cacheSummary.entryCount} files
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-lg">
              <div className="text-xs text-slate-500">Disk Footprint</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatBytes(cacheSummary.totalBytes)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Model Registry Table */}
      <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">Open-Source Speech Models</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            All weights are fetched once from Hugging Face Hub and executed locally with zero Google or cloud API calls.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {(Object.keys(TTS_ENGINES) as TtsEngineId[]).map((id) => {
            const spec = TTS_ENGINES[id];
            const isLoaded = Boolean(loadedTts[id]);
            const isBusy = loadingId === id;
            return (
              <div
                key={id}
                className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-900">{spec.name}</div>
                  <div className="text-xs font-mono tabular-nums text-slate-500">
                    TTS · {spec.repoId} · {spec.approxSize} · {spec.license}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isLoaded || loadingId !== null}
                  onClick={async () => {
                    setLoadingId(id);
                    try {
                      await onPreloadTts(id);
                    } finally {
                      setLoadingId(null);
                    }
                  }}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isLoaded
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                      : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {isLoaded ? 'Loaded in Worker' : isBusy ? 'Downloading...' : 'Preload Weights'}
                </button>
              </div>
            );
          })}

          {(Object.keys(STT_MODELS) as SttModelId[]).map((id) => {
            const spec = STT_MODELS[id];
            const isLoaded = Boolean(loadedStt[id]);
            const isBusy = loadingId === id;
            return (
              <div
                key={id}
                className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-900">{spec.name}</div>
                  <div className="text-xs font-mono tabular-nums text-slate-500">
                    STT · {spec.id} · {spec.approxSize} · {spec.license}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isLoaded || loadingId !== null}
                  onClick={async () => {
                    setLoadingId(id);
                    try {
                      await onPreloadStt(id);
                    } finally {
                      setLoadingId(null);
                    }
                  }}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isLoaded
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                      : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {isLoaded ? 'Loaded in Worker' : isBusy ? 'Downloading...' : 'Preload Weights'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
