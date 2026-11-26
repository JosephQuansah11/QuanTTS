export type TtsEngineId = 'kokoro' | 'vits';

export type SttModelId =
  | 'onnx-community/whisper-tiny.en'
  | 'onnx-community/whisper-base.en'
  | 'onnx-community/whisper-tiny';

export type ComputeDevice = 'wasm' | 'webgpu';

export type WorkspaceTab = 'tts' | 'stt' | 'models' | 'cli';

export interface VoiceOption {
  id: string;
  name: string;
  language: 'en-us' | 'en-gb';
  gender: 'Female' | 'Male';
  grade: string;
  description: string;
}

export interface DownloadProgressItem {
  file: string;
  progress: number;
  loaded?: number;
  total?: number;
  status: 'initiate' | 'download' | 'progress' | 'done' | 'ready';
}

export interface TtsClip {
  id: string;
  text: string;
  engine: TtsEngineId;
  modelName: string;
  voiceId: string;
  voiceLabel: string;
  speed: number;
  sampleRate: number;
  durationSec: number;
  wavBlobUrl: string;
  pcmData: Float32Array;
  phonemes?: string;
  createdAt: number;
  synthesisTimeMs: number;
}

export interface TranscriptChunk {
  text: string;
  timestamp: [number, number | null];
}

export interface SttResult {
  id: string;
  sourceName: string;
  modelId: SttModelId;
  modelLabel: string;
  text: string;
  chunks: TranscriptChunk[];
  durationSec: number;
  inferenceTimeMs: number;
  language: string;
  createdAt: number;
  audioUrl?: string;
  pcmData?: Float32Array;
}

export interface EngineLoadState {
  ttsLoaded: Partial<Record<TtsEngineId, boolean>>;
  ttsLoading: TtsEngineId | null;
  sttLoaded: Partial<Record<SttModelId, boolean>>;
  sttLoading: SttModelId | null;
  device: ComputeDevice;
}

export type WorkerRequest =
  | { id: string; type: 'load_tts'; engine: TtsEngineId; device: ComputeDevice }
  | {
      id: string;
      type: 'synthesize';
      engine: TtsEngineId;
      device: ComputeDevice;
      text: string;
      voice: string;
      speed: number;
    }
  | { id: string; type: 'load_stt'; modelId: SttModelId; device: ComputeDevice }
  | {
      id: string;
      type: 'transcribe';
      modelId: SttModelId;
      device: ComputeDevice;
      audio: Float32Array;
      language?: string;
    };

export type WorkerResponse =
  | {
      type: 'progress';
      requestId: string;
      scope: 'tts' | 'stt';
      modelId: string;
      item: DownloadProgressItem;
    }
  | {
      type: 'status';
      requestId: string;
      message: string;
    }
  | {
      type: 'tts_loaded';
      requestId: string;
      engine: TtsEngineId;
      device: ComputeDevice;
    }
  | {
      type: 'stt_loaded';
      requestId: string;
      modelId: SttModelId;
      device: ComputeDevice;
    }
  | {
      type: 'synthesize_result';
      requestId: string;
      audio: Float32Array;
      sampleRate: number;
      phonemes?: string;
      synthesisTimeMs: number;
      deviceUsed: ComputeDevice;
    }
  | {
      type: 'transcribe_result';
      requestId: string;
      text: string;
      chunks: TranscriptChunk[];
      inferenceTimeMs: number;
      deviceUsed: ComputeDevice;
    }
  | {
      type: 'error';
      requestId: string;
      error: string;
    };
