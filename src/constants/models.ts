import { SttModelId, TtsEngineId, VoiceOption } from '../types/speech';

export interface TtsEngineSpec {
  id: TtsEngineId;
  name: string;
  repoId: string;
  architecture: string;
  license: string;
  sampleRate: number;
  approxSize: string;
  summary: string;
}

export interface SttModelSpec {
  id: SttModelId;
  name: string;
  params: string;
  license: string;
  approxSize: string;
  multilingual: boolean;
  summary: string;
}

export const TTS_ENGINES: Record<TtsEngineId, TtsEngineSpec> = {
  kokoro: {
    id: 'kokoro',
    name: 'Kokoro-82M Neural',
    repoId: 'onnx-community/Kokoro-82M-v1.0-ONNX',
    architecture: 'StyleTTS2 · 82M params · q8 ONNX',
    license: 'Apache 2.0',
    sampleRate: 24000,
    approxSize: '~86 MB',
    summary: 'Studio-grade 24 kHz neural speech synthesis with 28 US/UK voices and eSpeak-NG phonemization.',
  },
  vits: {
    id: 'vits',
    name: 'MMS-VITS (Coqui Architecture)',
    repoId: 'Xenova/mms-tts-eng',
    architecture: 'VITS Variational · 36M params · q8 ONNX',
    license: 'CC-BY-NC 4.0',
    sampleRate: 16000,
    approxSize: '~35 MB',
    summary: 'Lightweight end-to-end VITS model matching Coqui TTS VITS architecture for rapid synthesis.',
  },
};

export const STT_MODELS: Record<SttModelId, SttModelSpec> = {
  'onnx-community/whisper-tiny.en': {
    id: 'onnx-community/whisper-tiny.en',
    name: 'Whisper Tiny (English)',
    params: '39M params · q8 ONNX',
    license: 'MIT',
    approxSize: '~40 MB',
    multilingual: false,
    summary: 'Fastest local Whisper encoder-decoder for English speech with word-segment timestamps.',
  },
  'onnx-community/whisper-base.en': {
    id: 'onnx-community/whisper-base.en',
    name: 'Whisper Base (English)',
    params: '74M params · q8 ONNX',
    license: 'MIT',
    approxSize: '~75 MB',
    multilingual: false,
    summary: 'Higher acoustic accuracy on accents, technical vocabulary, and noisy recordings.',
  },
  'onnx-community/whisper-tiny': {
    id: 'onnx-community/whisper-tiny',
    name: 'Whisper Tiny (Multilingual)',
    params: '39M params · q8 ONNX',
    license: 'MIT',
    approxSize: '~45 MB',
    multilingual: true,
    summary: 'Supports 99 spoken languages including Spanish, French, German, Japanese, and Hindi.',
  },
};

export const KOKORO_VOICES: VoiceOption[] = [
  { id: 'af_heart', name: 'Heart', language: 'en-us', gender: 'Female', grade: 'A', description: 'Warm, balanced editorial narration' },
  { id: 'af_bella', name: 'Bella', language: 'en-us', gender: 'Female', grade: 'A-', description: 'Expressive conversational timbre' },
  { id: 'af_nicole', name: 'Nicole', language: 'en-us', gender: 'Female', grade: 'B-', description: 'Intimate close-mic podcast tone' },
  { id: 'af_sarah', name: 'Sarah', language: 'en-us', gender: 'Female', grade: 'C+', description: 'Crisp documentary delivery' },
  { id: 'af_sky', name: 'Sky', language: 'en-us', gender: 'Female', grade: 'C-', description: 'Bright, airy instructional voice' },
  { id: 'af_nova', name: 'Nova', language: 'en-us', gender: 'Female', grade: 'C', description: 'Clear neutral broadcast reader' },
  { id: 'af_kore', name: 'Kore', language: 'en-us', gender: 'Female', grade: 'C+', description: 'Measured studio announcer' },
  { id: 'af_alloy', name: 'Alloy', language: 'en-us', gender: 'Female', grade: 'C', description: 'Even-paced technical reader' },
  { id: 'af_aoede', name: 'Aoede', language: 'en-us', gender: 'Female', grade: 'C+', description: 'Smooth literary storytelling' },
  { id: 'af_jessica', name: 'Jessica', language: 'en-us', gender: 'Female', grade: 'D', description: 'Casual everyday cadence' },
  { id: 'af_river', name: 'River', language: 'en-us', gender: 'Female', grade: 'D', description: 'Relaxed low-pitch delivery' },
  { id: 'am_michael', name: 'Michael', language: 'en-us', gender: 'Male', grade: 'C+', description: 'Grounded baritone narrator' },
  { id: 'am_fenrir', name: 'Fenrir', language: 'en-us', gender: 'Male', grade: 'C+', description: 'Deep resonant dramatic tone' },
  { id: 'am_puck', name: 'Puck', language: 'en-us', gender: 'Male', grade: 'C+', description: 'Energetic upbeat presenter' },
  { id: 'am_adam', name: 'Adam', language: 'en-us', gender: 'Male', grade: 'F+', description: 'Direct authoritative cadence' },
  { id: 'am_echo', name: 'Echo', language: 'en-us', gender: 'Male', grade: 'D', description: 'Smooth mid-range announcer' },
  { id: 'am_eric', name: 'Eric', language: 'en-us', gender: 'Male', grade: 'D', description: 'Crisp conversational voice' },
  { id: 'am_liam', name: 'Liam', language: 'en-us', gender: 'Male', grade: 'D', description: 'Youthful clear inflection' },
  { id: 'am_onyx', name: 'Onyx', language: 'en-us', gender: 'Male', grade: 'D', description: 'Low-register studio read' },
  { id: 'bf_emma', name: 'Emma', language: 'en-gb', gender: 'Female', grade: 'B-', description: 'Received Pronunciation clarity' },
  { id: 'bf_isabella', name: 'Isabella', language: 'en-gb', gender: 'Female', grade: 'C', description: 'Polished British editorial' },
  { id: 'bf_alice', name: 'Alice', language: 'en-gb', gender: 'Female', grade: 'D', description: 'Articulate documentary tone' },
  { id: 'bf_lily', name: 'Lily', language: 'en-gb', gender: 'Female', grade: 'D', description: 'Soft British storytelling' },
  { id: 'bm_george', name: 'George', language: 'en-gb', gender: 'Male', grade: 'C', description: 'Classic British broadcast voice' },
  { id: 'bm_fable', name: 'Fable', language: 'en-gb', gender: 'Male', grade: 'C', description: 'Expressive audiobook reader' },
  { id: 'bm_lewis', name: 'Lewis', language: 'en-gb', gender: 'Male', grade: 'D+', description: 'Calm British narrator' },
  { id: 'bm_daniel', name: 'Daniel', language: 'en-gb', gender: 'Male', grade: 'D', description: 'Crisp UK newsreader cadence' },
];

export const TTS_SAMPLE_PROMPTS = [
  {
    label: 'Studio Intro',
    text: 'Welcome to VoxLocal. Every word you hear is synthesized directly on your machine using open-source neural weights, with zero cloud APIs or external audio servers.',
  },
  {
    label: 'Technical Briefing',
    text: 'Quantized eight-bit ONNX inference brings Kokoro eighty-two million and OpenAI Whisper into standard web workers, achieving real-time synthesis and transcription locally.',
  },
  {
    label: 'Audiobook Passage',
    text: 'Through the high arched windows of the observatory, the morning fog drifted silently over the pines, carrying the faint sound of distant bells.',
  },
  {
    label: 'Roundtrip Check',
    text: 'Testing speech recognition accuracy on numbers and punctuation: forty-two samples recorded at twenty-four kilohertz on November twenty-sixth.',
  },
];

export const WHISPER_LANGUAGES = [
  { code: 'english', label: 'English' },
  { code: 'spanish', label: 'Spanish' },
  { code: 'french', label: 'French' },
  { code: 'german', label: 'German' },
  { code: 'italian', label: 'Italian' },
  { code: 'portuguese', label: 'Portuguese' },
  { code: 'japanese', label: 'Japanese' },
  { code: 'chinese', label: 'Chinese' },
  { code: 'hindi', label: 'Hindi' },
  { code: 'arabic', label: 'Arabic' },
];
