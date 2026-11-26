import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ComputeDevice,
  DownloadProgressItem,
  SttModelId,
  TranscriptChunk,
  TtsEngineId,
  WorkerRequest,
  WorkerResponse,
} from '../types/speech';

interface PendingRequest {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  resolve: (value: any) => void;
  reject: (err: Error) => void;
}

export function useSpeechWorker() {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<string, PendingRequest>>(new Map());

  const [webGpuSupported, setWebGpuSupported] = useState(false);
  const [device, setDevice] = useState<ComputeDevice>('wasm');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [downloads, setDownloads] = useState<Record<string, DownloadProgressItem>>({});
  const [loadedTts, setLoadedTts] = useState<Partial<Record<TtsEngineId, boolean>>>({});
  const [loadedStt, setLoadedStt] = useState<Partial<Record<SttModelId, boolean>>>({});

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const nav = navigator as any;
        if (nav.gpu) {
          const adapter = await nav.gpu.requestAdapter();
          if (adapter && active) {
            setWebGpuSupported(true);
          }
        }
      } catch {
        // Ignore WebGPU detection failure; WASM remains active
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const getWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;

    const worker = new Worker(new URL('../workers/speechWorker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;

      if (msg.type === 'progress') {
        setDownloads((prev) => ({
          ...prev,
          [msg.item.file]: msg.item,
        }));
        return;
      }

      if (msg.type === 'status') {
        setStatusMessage(msg.message);
        return;
      }

      if (msg.type === 'tts_loaded') {
        setLoadedTts((prev) => ({ ...prev, [msg.engine]: true }));
        const pending = pendingRef.current.get(msg.requestId);
        // Only resolve if this request was specifically load_tts
        if (pending && msg.requestId.startsWith('load_tts_')) {
          pendingRef.current.delete(msg.requestId);
          setStatusMessage('');
          pending.resolve(msg);
        }
        return;
      }

      if (msg.type === 'stt_loaded') {
        setLoadedStt((prev) => ({ ...prev, [msg.modelId]: true }));
        const pending = pendingRef.current.get(msg.requestId);
        if (pending && msg.requestId.startsWith('load_stt_')) {
          pendingRef.current.delete(msg.requestId);
          setStatusMessage('');
          pending.resolve(msg);
        }
        return;
      }

      if (msg.type === 'synthesize_result' || msg.type === 'transcribe_result') {
        const pending = pendingRef.current.get(msg.requestId);
        if (pending) {
          pendingRef.current.delete(msg.requestId);
          setStatusMessage('');
          setDownloads({});
          pending.resolve(msg);
        }
        return;
      }

      if (msg.type === 'error') {
        const pending = pendingRef.current.get(msg.requestId);
        if (pending) {
          pendingRef.current.delete(msg.requestId);
          setStatusMessage('');
          setDownloads({});
          pending.reject(new Error(msg.error));
        }
      }
    };

    worker.onerror = (err) => {
      const error = new Error(err.message || 'Speech worker encountered an unexpected error.');
      pendingRef.current.forEach((p) => p.reject(error));
      pendingRef.current.clear();
      setStatusMessage('');
    };

    workerRef.current = worker;
    return worker;
  }, []);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  const sendRequest = useCallback(
    <T,>(req: WorkerRequest, transfer?: Transferable[]): Promise<T> => {
      const worker = getWorker();
      return new Promise<T>((resolve, reject) => {
        pendingRef.current.set(req.id, { resolve, reject });
        if (transfer && transfer.length > 0) {
          worker.postMessage(req, transfer);
        } else {
          worker.postMessage(req);
        }
      });
    },
    [getWorker]
  );

  const loadTtsEngine = useCallback(
    async (engine: TtsEngineId) => {
      const id = `load_tts_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await sendRequest({ id, type: 'load_tts', engine, device });
      setDownloads({});
    },
    [device, sendRequest]
  );

  const synthesizeSpeech = useCallback(
    async (params: { engine: TtsEngineId; text: string; voice: string; speed: number }) => {
      const id = `synth_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      return sendRequest<{
        audio: Float32Array;
        sampleRate: number;
        phonemes?: string;
        synthesisTimeMs: number;
        deviceUsed: ComputeDevice;
      }>({
        id,
        type: 'synthesize',
        engine: params.engine,
        device,
        text: params.text,
        voice: params.voice,
        speed: params.speed,
      });
    },
    [device, sendRequest]
  );

  const loadSttModel = useCallback(
    async (modelId: SttModelId) => {
      const id = `load_stt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await sendRequest({ id, type: 'load_stt', modelId, device });
      setDownloads({});
    },
    [device, sendRequest]
  );

  const transcribeAudio = useCallback(
    async (params: { modelId: SttModelId; audio: Float32Array; language?: string }) => {
      const id = `stt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      // Copy PCM buffer before transfer so caller retains its own Float32Array for waveform UI
      const copy = params.audio.slice();
      return sendRequest<{
        text: string;
        chunks: TranscriptChunk[];
        inferenceTimeMs: number;
        deviceUsed: ComputeDevice;
      }>(
        {
          id,
          type: 'transcribe',
          modelId: params.modelId,
          device,
          audio: copy,
          language: params.language,
        },
        [copy.buffer]
      );
    },
    [device, sendRequest]
  );

  return {
    webGpuSupported,
    device,
    setDevice,
    statusMessage,
    downloads: Object.values(downloads),
    loadedTts,
    loadedStt,
    loadTtsEngine,
    synthesizeSpeech,
    loadSttModel,
    transcribeAudio,
  };
}
