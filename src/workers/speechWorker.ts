import { env, pipeline } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';
import type {
  ComputeDevice,
  SttModelId,
  TranscriptChunk,
  TtsEngineId,
  WorkerRequest,
  WorkerResponse,
} from '../types/speech';

// Configure Hugging Face Transformers to download open-source ONNX weights once and persist in browser Cache API
env.allowLocalModels = false;
env.useBrowserCache = true;

let kokoroInstance: KokoroTTS | null = null;
let kokoroDevice: ComputeDevice | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let vitsPipeline: any = null;
let vitsDevice: ComputeDevice | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const whisperCache = new Map<string, any>();

function post(msg: WorkerResponse, transfer?: Transferable[]) {
  if (transfer && transfer.length > 0) {
    self.postMessage(msg, { transfer });
  } else {
    self.postMessage(msg);
  }
}

function makeProgressCallback(requestId: string, scope: 'tts' | 'stt', modelId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (info: any) => {
    if (!info || !info.file) return;
    const progress =
      typeof info.progress === 'number'
        ? Math.min(100, Math.max(0, info.progress))
        : info.status === 'done'
          ? 100
          : 0;
    post({
      type: 'progress',
      requestId,
      scope,
      modelId,
      item: {
        file: String(info.file),
        progress,
        loaded: typeof info.loaded === 'number' ? info.loaded : undefined,
        total: typeof info.total === 'number' ? info.total : undefined,
        status: info.status || 'progress',
      },
    });
  };
}

async function ensureKokoro(
  requestId: string,
  preferredDevice: ComputeDevice
): Promise<{ instance: KokoroTTS; deviceUsed: ComputeDevice }> {
  if (kokoroInstance && kokoroDevice === preferredDevice) {
    return { instance: kokoroInstance, deviceUsed: preferredDevice };
  }

  const modelId = 'onnx-community/Kokoro-82M-v1.0-ONNX';
  const tryLoad = async (device: ComputeDevice) => {
    post({
      type: 'status',
      requestId,
      message: `Loading Kokoro-82M (${device.toUpperCase()})...`,
    });
    const dtype = device === 'webgpu' ? 'fp32' : 'q8';
    return KokoroTTS.from_pretrained(modelId, {
      dtype,
      device,
      progress_callback: makeProgressCallback(requestId, 'tts', modelId),
    });
  };

  try {
    kokoroInstance = await tryLoad(preferredDevice);
    kokoroDevice = preferredDevice;
    return { instance: kokoroInstance, deviceUsed: preferredDevice };
  } catch (err) {
    if (preferredDevice === 'webgpu') {
      post({
        type: 'status',
        requestId,
        message: 'WebGPU unavailable for Kokoro-82M; falling back to WASM...',
      });
      kokoroInstance = await tryLoad('wasm');
      kokoroDevice = 'wasm';
      return { instance: kokoroInstance, deviceUsed: 'wasm' };
    }
    throw err;
  }
}

async function ensureVits(
  requestId: string,
  preferredDevice: ComputeDevice
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ instance: any; deviceUsed: ComputeDevice }> {
  if (vitsPipeline && vitsDevice === preferredDevice) {
    return { instance: vitsPipeline, deviceUsed: preferredDevice };
  }

  const modelId = 'Xenova/mms-tts-eng';
  const tryLoad = async (device: ComputeDevice) => {
    post({
      type: 'status',
      requestId,
      message: `Loading MMS-VITS neural TTS (${device.toUpperCase()})...`,
    });
    return pipeline('text-to-speech', modelId, {
      dtype: device === 'webgpu' ? 'fp32' : 'q8',
      device,
      progress_callback: makeProgressCallback(requestId, 'tts', modelId),
    });
  };

  try {
    vitsPipeline = await tryLoad(preferredDevice);
    vitsDevice = preferredDevice;
    return { instance: vitsPipeline, deviceUsed: preferredDevice };
  } catch (err) {
    if (preferredDevice === 'webgpu') {
      post({
        type: 'status',
        requestId,
        message: 'WebGPU fallback to WASM for MMS-VITS...',
      });
      vitsPipeline = await tryLoad('wasm');
      vitsDevice = 'wasm';
      return { instance: vitsPipeline, deviceUsed: 'wasm' };
    }
    throw err;
  }
}

async function ensureWhisper(
  requestId: string,
  modelId: SttModelId,
  preferredDevice: ComputeDevice
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ instance: any; deviceUsed: ComputeDevice }> {
  const key = `${modelId}::${preferredDevice}`;
  if (whisperCache.has(key)) {
    return { instance: whisperCache.get(key), deviceUsed: preferredDevice };
  }

  const tryLoad = async (device: ComputeDevice) => {
    post({
      type: 'status',
      requestId,
      message: `Loading ${modelId.split('/')[1]} (${device.toUpperCase()})...`,
    });
    return pipeline('automatic-speech-recognition', modelId, {
      dtype: device === 'webgpu' ? 'fp32' : 'q8',
      device,
      progress_callback: makeProgressCallback(requestId, 'stt', modelId),
    });
  };

  try {
    const pipe = await tryLoad(preferredDevice);
    whisperCache.set(key, pipe);
    return { instance: pipe, deviceUsed: preferredDevice };
  } catch (err) {
    if (preferredDevice === 'webgpu') {
      const wasmKey = `${modelId}::wasm`;
      if (whisperCache.has(wasmKey)) {
        return { instance: whisperCache.get(wasmKey), deviceUsed: 'wasm' };
      }
      post({
        type: 'status',
        requestId,
        message: 'Falling back to WASM backend for Whisper...',
      });
      const pipe = await tryLoad('wasm');
      whisperCache.set(wasmKey, pipe);
      return { instance: pipe, deviceUsed: 'wasm' };
    }
    throw err;
  }
}

function concatAudioChunks(chunks: Float32Array[], sampleRate: number, pauseSec = 0.08): Float32Array {
  if (chunks.length === 1) return chunks[0];
  const gapSamples = Math.floor(sampleRate * pauseSec);
  const totalLen =
    chunks.reduce((acc, c) => acc + c.length, 0) + Math.max(0, chunks.length - 1) * gapSamples;
  const output = new Float32Array(totalLen);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    output.set(chunks[i], offset);
    offset += chunks[i].length;
    if (i < chunks.length - 1) {
      offset += gapSamples;
    }
  }
  return output;
}

function splitSentencesForTts(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const rawParts = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [cleaned];
  const segments: string[] = [];
  let buffer = '';
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if ((buffer + ' ' + trimmed).trim().length <= 220) {
      buffer = (buffer + ' ' + trimmed).trim();
    } else {
      if (buffer) segments.push(buffer);
      buffer = trimmed;
    }
  }
  if (buffer) segments.push(buffer);
  return segments;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'load_tts') {
      if (req.engine === 'kokoro') {
        const { deviceUsed } = await ensureKokoro(req.id, req.device);
        post({ type: 'tts_loaded', requestId: req.id, engine: 'kokoro', device: deviceUsed });
      } else {
        const { deviceUsed } = await ensureVits(req.id, req.device);
        post({ type: 'tts_loaded', requestId: req.id, engine: 'vits', device: deviceUsed });
      }
      return;
    }

    if (req.type === 'synthesize') {
      const t0 = performance.now();
      const segments = splitSentencesForTts(req.text);
      if (segments.length === 0) {
        throw new Error('Please enter text to synthesize.');
      }

      if (req.engine === 'kokoro') {
        const { instance, deviceUsed } = await ensureKokoro(req.id, req.device);
        post({ type: 'tts_loaded', requestId: req.id, engine: 'kokoro', device: deviceUsed });

        const audioParts: Float32Array[] = [];
        const phonemeParts: string[] = [];

        for (let i = 0; i < segments.length; i++) {
          post({
            type: 'status',
            requestId: req.id,
            message:
              segments.length > 1
                ? `Synthesizing segment ${i + 1} of ${segments.length} with Kokoro-82M...`
                : 'Synthesizing waveform with Kokoro-82M...',
          });

          // Use stream for single segment to also capture phonemes cleanly
          for await (const chunk of instance.stream(segments[i], {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            voice: req.voice as any,
            speed: req.speed,
          })) {
            audioParts.push(new Float32Array(chunk.audio.audio));
            if (chunk.phonemes) phonemeParts.push(chunk.phonemes);
          }
        }

        const merged = concatAudioChunks(audioParts, 24000, 0.08);
        const synthesisTimeMs = Math.round(performance.now() - t0);
        post(
          {
            type: 'synthesize_result',
            requestId: req.id,
            audio: merged,
            sampleRate: 24000,
            phonemes: phonemeParts.join(' '),
            synthesisTimeMs,
            deviceUsed,
          },
          [merged.buffer]
        );
        return;
      }

      // MMS-VITS engine
      const { instance, deviceUsed } = await ensureVits(req.id, req.device);
      post({ type: 'tts_loaded', requestId: req.id, engine: 'vits', device: deviceUsed });

      const audioParts: Float32Array[] = [];
      let sampleRate = 16000;
      for (let i = 0; i < segments.length; i++) {
        post({
          type: 'status',
          requestId: req.id,
          message:
            segments.length > 1
              ? `Synthesizing segment ${i + 1} of ${segments.length} with MMS-VITS...`
              : 'Synthesizing waveform with MMS-VITS...',
        });
        const out = await instance(segments[i]);
        sampleRate = out.sampling_rate || 16000;
        audioParts.push(new Float32Array(out.audio));
      }

      const merged = concatAudioChunks(audioParts, sampleRate, 0.08);
      const synthesisTimeMs = Math.round(performance.now() - t0);
      post(
        {
          type: 'synthesize_result',
          requestId: req.id,
          audio: merged,
          sampleRate,
          synthesisTimeMs,
          deviceUsed,
        },
        [merged.buffer]
      );
      return;
    }

    if (req.type === 'load_stt') {
      const { deviceUsed } = await ensureWhisper(req.id, req.modelId, req.device);
      post({ type: 'stt_loaded', requestId: req.id, modelId: req.modelId, device: deviceUsed });
      return;
    }

    if (req.type === 'transcribe') {
      const t0 = performance.now();
      const { instance, deviceUsed } = await ensureWhisper(req.id, req.modelId, req.device);
      post({ type: 'stt_loaded', requestId: req.id, modelId: req.modelId, device: deviceUsed });

      post({
        type: 'status',
        requestId: req.id,
        message: 'Running Whisper decoder on 16 kHz audio...',
      });

      const isMultilingual = req.modelId === 'onnx-community/whisper-tiny';
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const options: Record<string, any> = {
        return_timestamps: true,
        chunk_length_s: 30,
        stride_length_s: 5,
      };
      if (isMultilingual && req.language) {
        options.language = req.language;
        options.task = 'transcribe';
      }

      const output = await instance(req.audio, options);
      const inferenceTimeMs = Math.round(performance.now() - t0);

      const chunks: TranscriptChunk[] = Array.isArray(output?.chunks)
        ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
          output.chunks.map((c: any) => ({
            text: String(c.text || '').trim(),
            timestamp: [
              typeof c.timestamp?.[0] === 'number' ? c.timestamp[0] : 0,
              typeof c.timestamp?.[1] === 'number' ? c.timestamp[1] : null,
            ],
          }))
        : [];

      post({
        type: 'transcribe_result',
        requestId: req.id,
        text: String(output?.text || '').trim(),
        chunks,
        inferenceTimeMs,
        deviceUsed,
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    post({
      type: 'error',
      requestId: req.id,
      error: message,
    });
  }
};
