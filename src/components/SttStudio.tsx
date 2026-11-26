import {
  Mic,
  Square,
  Upload,
  Loader2,
  Copy,
  Check,
  FileText,
  Sparkles,
  ArrowRightLeft,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { STT_MODELS, WHISPER_LANGUAGES } from '../constants/models';
import type {
  ComputeDevice,
  DownloadProgressItem,
  SttModelId,
  SttResult,
  TranscriptChunk,
  TtsClip,
} from '../types/speech';
import {
  decodeAudioToMono16k,
  encodeWav,
  formatSrt,
  formatTimecode,
  resampleMonoTo16k,
} from '../utils/audio';
import { ModelDownloadBanner } from './ModelDownloadBanner';
import { WaveformPlayer } from './WaveformPlayer';

interface SttStudioProps {
  modelId: SttModelId;
  onModelChange: (id: SttModelId) => void;
  language: string;
  onLanguageChange: (lang: string) => void;
  results: SttResult[];
  activeResultId: string | null;
  onSelectResult: (id: string) => void;
  onResultCreated: (result: SttResult) => void;
  pendingRoundtripClip: TtsClip | null;
  onConsumeRoundtripClip: () => void;
  onSendTextToTts: (text: string) => void;
  transcribeAudio: (params: {
    modelId: SttModelId;
    audio: Float32Array;
    language?: string;
  }) => Promise<{
    text: string;
    chunks: TranscriptChunk[];
    inferenceTimeMs: number;
    deviceUsed: ComputeDevice;
  }>;
  synthesizeSampleForStt: (text: string) => Promise<{ audio: Float32Array; sampleRate: number }>;
  loadedStt: Partial<Record<SttModelId, boolean>>;
  statusMessage: string;
  downloads: DownloadProgressItem[];
}

interface PreparedAudio {
  sourceName: string;
  samples16k: Float32Array;
  durationSec: number;
  previewBlobUrl: string;
}

export function SttStudio({
  modelId,
  onModelChange,
  language,
  onLanguageChange,
  results,
  activeResultId,
  onSelectResult,
  onResultCreated,
  pendingRoundtripClip,
  onConsumeRoundtripClip,
  onSendTextToTts,
  transcribeAudio,
  synthesizeSampleForStt,
  loadedStt,
  statusMessage,
  downloads,
}: SttStudioProps) {
  const [preparedAudio, setPreparedAudio] = useState<PreparedAudio | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [seekToSec, setSeekToSec] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const analyserCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const modelSpec = STT_MODELS[modelId];
  const activeResult = useMemo(
    () => results.find((r) => r.id === activeResultId) || results[0] || null,
    [results, activeResultId]
  );

  // Accept roundtrip audio pushed from TTS Studio
  useEffect(() => {
    if (!pendingRoundtripClip) return;
    let cancelled = false;
    (async () => {
      setIsDecoding(true);
      setError(null);
      try {
        const samples16k = await resampleMonoTo16k(
          pendingRoundtripClip.pcmData,
          pendingRoundtripClip.sampleRate
        );
        if (cancelled) return;
        const wavBlob = encodeWav(samples16k, 16000);
        setPreparedAudio({
          sourceName: `TTS Roundtrip (${pendingRoundtripClip.voiceLabel})`,
          samples16k,
          durationSec: pendingRoundtripClip.durationSec,
          previewBlobUrl: URL.createObjectURL(wavBlob),
        });
        onConsumeRoundtripClip();
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to prepare TTS audio.');
        }
      } finally {
        if (!cancelled) setIsDecoding(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pendingRoundtripClip, onConsumeRoundtripClip]);

  // Cleanup microphone & animation frame on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const handleFile = async (file: File) => {
    setError(null);
    setIsDecoding(true);
    try {
      const buf = await file.arrayBuffer();
      const decoded = await decodeAudioToMono16k(buf);
      setPreparedAudio({
        sourceName: file.name,
        samples16k: decoded.samples,
        durationSec: decoded.durationSec,
        previewBlobUrl: decoded.previewBlobUrl,
      });
    } catch {
      setError('Could not decode audio file. Please use WAV, MP3, WebM, OGG, M4A, or FLAC.');
    } finally {
      setIsDecoding(false);
    }
  };

  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);

      const drawMeter = () => {
        const canvas = analyserCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const bars = 40;
        const gap = 3;
        const barWidth = (canvas.width - gap * (bars - 1)) / bars;

        for (let i = 0; i < bars; i++) {
          const val = data[i % data.length] / 255;
          const barHeight = Math.max(4, val * (canvas.height - 8));
          const x = i * (barWidth + gap);
          const y = (canvas.height - barHeight) / 2;
          ctx.fillStyle = val > 0.45 ? '#4F46E5' : '#94A3B8';
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, 2);
          ctx.fill();
        }

        animFrameRef.current = requestAnimationFrame(drawMeter);
      };

      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        if (animFrameRef.current) {
          cancelAnimationFrame(animFrameRef.current);
          animFrameRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        if (audioCtxRef.current) {
          audioCtxRef.current.close().catch(() => {});
          audioCtxRef.current = null;
        }

        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setIsDecoding(true);
        try {
          const buf = await blob.arrayBuffer();
          const decoded = await decodeAudioToMono16k(buf);
          setPreparedAudio({
            sourceName: `Microphone Recording (${decoded.durationSec.toFixed(1)}s)`,
            samples16k: decoded.samples,
            durationSec: decoded.durationSec,
            previewBlobUrl: decoded.previewBlobUrl,
          });
        } catch {
          setError('Failed to decode recorded microphone audio.');
        } finally {
          setIsDecoding(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      setIsRecording(true);
      setRecordingSec(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 0.1);
      }, 100);
      animFrameRef.current = requestAnimationFrame(drawMeter);
    } catch {
      setError('Microphone permission denied or unavailable in this browser.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleGenerateLocalTestAudio = async () => {
    setError(null);
    setIsGeneratingSample(true);
    try {
      const sampleText =
        'Open source speech recognition with Whisper runs locally inside your browser without sending audio to cloud servers.';
      const { audio, sampleRate } = await synthesizeSampleForStt(sampleText);
      const samples16k = await resampleMonoTo16k(audio, sampleRate);
      const wavBlob = encodeWav(samples16k, 16000);
      setPreparedAudio({
        sourceName: 'Local Test Clip (MMS-VITS)',
        samples16k,
        durationSec: samples16k.length / 16000,
        previewBlobUrl: URL.createObjectURL(wavBlob),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate test clip.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const handleTranscribe = async () => {
    if (!preparedAudio) {
      setError('Record from your microphone or upload an audio file first.');
      return;
    }
    setError(null);
    setIsTranscribing(true);
    try {
      const res = await transcribeAudio({
        modelId,
        audio: preparedAudio.samples16k,
        language: modelSpec.multilingual ? language : undefined,
      });

      const sttResult: SttResult = {
        id: `stt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sourceName: preparedAudio.sourceName,
        modelId,
        modelLabel: modelSpec.name,
        text: res.text || '(No speech detected in audio)',
        chunks: res.chunks,
        durationSec: preparedAudio.durationSec,
        inferenceTimeMs: res.inferenceTimeMs,
        language: modelSpec.multilingual ? language : 'english',
        createdAt: Date.now(),
        audioUrl: preparedAudio.previewBlobUrl,
        pcmData: preparedAudio.samples16k,
      };
      onResultCreated(sttResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Whisper transcription failed.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleCopy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadTextFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Audio Capture & Transcript Output */}
      <div className="lg:col-span-8 space-y-6">
        <div className="border border-slate-200 bg-white rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                Speech-to-Text Transcription
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                {modelSpec.name} · {modelSpec.params} · {modelSpec.license}
              </p>
            </div>

            <div className="flex items-center bg-slate-100 p-1 rounded-lg">
              {(Object.keys(STT_MODELS) as SttModelId[]).map((id) => {
                const shortLabel =
                  id === 'onnx-community/whisper-tiny.en'
                    ? 'Tiny.en'
                    : id === 'onnx-community/whisper-base.en'
                      ? 'Base.en'
                      : 'Multilingual';
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onModelChange(id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      modelId === id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dual Input Capture: Live Microphone + File Dropzone */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Microphone Recorder */}
            <div className="border border-slate-200 bg-slate-50/50 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Microphone Capture</span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {isRecording ? `REC ${formatTimecode(recordingSec)}` : '16 kHz Mono'}
                </span>
              </div>

              <div className="h-14 flex items-center justify-center bg-white border border-slate-200/80 rounded-lg px-3">
                {isRecording ? (
                  <canvas ref={analyserCanvasRef} width={280} height={44} className="w-full h-11" />
                ) : (
                  <span className="text-xs text-slate-400">
                    Ready to record live speech locally
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={isRecording ? stopRecording : startRecording}
                disabled={isDecoding || isTranscribing}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  isRecording
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop Recording</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Start Microphone</span>
                  </>
                )}
              </button>
            </div>

            {/* File Upload Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFile(file);
              }}
              className={`border border-dashed rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors ${
                isDragging
                  ? 'border-indigo-600 bg-indigo-50/40'
                  : 'border-slate-300 bg-slate-50/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.wav,.mp3,.ogg,.webm,.m4a,.flac"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                  e.target.value = '';
                }}
              />
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Audio File Input</span>
                <span className="text-xs text-slate-500">WAV · MP3 · M4A · OGG</span>
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                Drop an audio recording here or browse locally. Decoded completely on-device via Web Audio API.
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isDecoding || isRecording}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isDecoding ? 'Decoding...' : 'Browse File'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleGenerateLocalTestAudio}
                  disabled={isGeneratingSample || isTranscribing}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isGeneratingSample ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Test Clip</span>
                </button>
              </div>
            </div>
          </div>

          {/* Prepared Audio Preview + Run Whisper CTA */}
          {preparedAudio && (
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 truncate">
                  Ready: {preparedAudio.sourceName}
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                  {preparedAudio.durationSec.toFixed(2)}s · 16,000 Hz mono PCM ·{' '}
                  {loadedStt[modelId]
                    ? 'Whisper cached in RAM'
                    : `First run downloads ${modelSpec.approxSize}`}
                </p>
              </div>

              <button
                type="button"
                disabled={isTranscribing || isDecoding}
                onClick={handleTranscribe}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isTranscribing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                <span>{isTranscribing ? 'Transcribing...' : 'Transcribe with Whisper'}</span>
              </button>
            </div>
          )}

          {error && (
            <div className="px-4 py-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}
        </div>

        {(statusMessage || downloads.length > 0) && (isTranscribing || isGeneratingSample) && (
          <ModelDownloadBanner statusMessage={statusMessage} downloads={downloads} />
        )}

        {/* Active Transcript Result */}
        {activeResult ? (
          <div className="space-y-4">
            {activeResult.audioUrl && (
              <WaveformPlayer
                audioUrl={activeResult.audioUrl}
                pcmData={activeResult.pcmData}
                sampleRate={16000}
                title={`Source Audio · ${activeResult.sourceName}`}
                subtitle={`${activeResult.modelLabel} · ${activeResult.durationSec.toFixed(2)}s audio · transcribed in ${activeResult.inferenceTimeMs} ms`}
                downloadFilename="voxlocal-stt-source.wav"
                seekToSec={seekToSec}
              />
            )}

            <div className="border border-slate-200 bg-white rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Transcript Output</h2>
                  <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                    {activeResult.modelLabel} · {activeResult.language} ·{' '}
                    {activeResult.chunks.length} segments · {activeResult.inferenceTimeMs} ms
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(activeResult.text)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(activeResult.text, 'transcript.txt', 'text/plain')
                    }
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    .TXT
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        formatSrt(activeResult.chunks),
                        'transcript.srt',
                        'application/x-subrip'
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    .SRT
                  </button>
                  <button
                    type="button"
                    onClick={() => onSendTextToTts(activeResult.text)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Speak in TTS</span>
                  </button>
                </div>
              </div>

              <p className="text-[15px] leading-relaxed text-slate-900 select-text">
                {activeResult.text}
              </p>

              {activeResult.chunks.length > 0 && (
                <div className="pt-4 border-t border-slate-100">
                  <h3 className="text-xs font-semibold text-slate-700 mb-3">
                    Timestamped Segments (click to seek audio)
                  </h3>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {activeResult.chunks.map((chunk, idx) => {
                      const start = chunk.timestamp[0] ?? 0;
                      const end = chunk.timestamp[1];
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSeekToSec(start)}
                          className="w-full flex items-baseline gap-4 px-4 py-2.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <span className="text-xs font-mono tabular-nums text-indigo-600 shrink-0">
                            {formatTimecode(start)}
                            {typeof end === 'number' ? ` – ${formatTimecode(end)}` : ''}
                          </span>
                          <span className="text-sm text-slate-800">{chunk.text}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="border border-slate-200 bg-white rounded-xl p-8 text-center">
            <p className="text-sm font-medium text-slate-800">No transcripts yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Record with your microphone, upload an audio file, or click Test Clip to run OpenAI Whisper locally.
            </p>
          </div>
        )}
      </div>

      {/* Right Model Configuration & Session History */}
      <aside className="lg:col-span-4 space-y-6">
        <div className="border border-slate-200 bg-white rounded-xl p-5 space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">Whisper Configuration</h2>
            <p className="text-xs text-slate-500 mt-0.5">{modelSpec.summary}</p>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Repository</span>
              <span className="font-mono text-slate-800 truncate max-w-[190px]">
                {modelSpec.id.split('/')[1]}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Download Size</span>
              <span className="font-mono tabular-nums text-slate-800">{modelSpec.approxSize}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Input Format</span>
              <span className="font-mono tabular-nums text-slate-800">16 kHz Mono PCM</span>
            </div>
          </div>

          {modelSpec.multilingual && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <label htmlFor="whisper-language" className="block text-xs font-medium text-slate-700">
                Spoken Language
              </label>
              <select
                id="whisper-language"
                value={language}
                onChange={(e) => onLanguageChange(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                {WHISPER_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {results.length > 0 && (
          <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Transcript History</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {results.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[360px] overflow-y-auto">
              {results.map((item) => {
                const selected = activeResult?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectResult(item.id)}
                    className={`w-full text-left px-5 py-3 transition-colors cursor-pointer ${
                      selected ? 'bg-indigo-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-xs font-medium text-slate-900 truncate">{item.sourceName}</p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">{item.text}</p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-1">
                      {item.durationSec.toFixed(1)}s · {item.inferenceTimeMs} ms
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
