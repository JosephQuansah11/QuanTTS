import { Volume2, Loader2, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { KOKORO_VOICES, TTS_ENGINES, TTS_SAMPLE_PROMPTS } from '../constants/models';
import type {
  ComputeDevice,
  DownloadProgressItem,
  TtsClip,
  TtsEngineId,
} from '../types/speech';
import { encodeWav } from '../utils/audio';
import { ModelDownloadBanner } from './ModelDownloadBanner';
import { WaveformPlayer } from './WaveformPlayer';

interface TtsStudioProps {
  text: string;
  onTextChange: (next: string) => void;
  engine: TtsEngineId;
  onEngineChange: (next: TtsEngineId) => void;
  voiceId: string;
  onVoiceChange: (next: string) => void;
  speed: number;
  onSpeedChange: (next: number) => void;
  clips: TtsClip[];
  activeClipId: string | null;
  onSelectClip: (id: string) => void;
  onClipCreated: (clip: TtsClip) => void;
  onDeleteClip: (id: string) => void;
  onSendToStt: (clip: TtsClip) => void;
  synthesizeSpeech: (params: {
    engine: TtsEngineId;
    text: string;
    voice: string;
    speed: number;
  }) => Promise<{
    audio: Float32Array;
    sampleRate: number;
    phonemes?: string;
    synthesisTimeMs: number;
    deviceUsed: ComputeDevice;
  }>;
  loadedTts: Partial<Record<TtsEngineId, boolean>>;
  statusMessage: string;
  downloads: DownloadProgressItem[];
}

export function TtsStudio({
  text,
  onTextChange,
  engine,
  onEngineChange,
  voiceId,
  onVoiceChange,
  speed,
  onSpeedChange,
  clips,
  activeClipId,
  onSelectClip,
  onClipCreated,
  onDeleteClip,
  onSendToStt,
  synthesizeSpeech,
  loadedTts,
  statusMessage,
  downloads,
}: TtsStudioProps) {
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accentFilter, setAccentFilter] = useState<'all' | 'en-us' | 'en-gb'>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'Female' | 'Male'>('all');
  const [showPhonemes, setShowPhonemes] = useState(false);

  const filteredVoices = useMemo(() => {
    return KOKORO_VOICES.filter((v) => {
      if (accentFilter !== 'all' && v.language !== accentFilter) return false;
      if (genderFilter !== 'all' && v.gender !== genderFilter) return false;
      return true;
    });
  }, [accentFilter, genderFilter]);

  const selectedVoice = useMemo(
    () => KOKORO_VOICES.find((v) => v.id === voiceId) || KOKORO_VOICES[0],
    [voiceId]
  );

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) || clips[0] || null,
    [clips, activeClipId]
  );

  const engineSpec = TTS_ENGINES[engine];
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  const handleSynthesize = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Enter text before running synthesis.');
      return;
    }
    setError(null);
    setIsSynthesizing(true);
    try {
      const result = await synthesizeSpeech({
        engine,
        text: trimmed,
        voice: voiceId,
        speed,
      });
      const wavBlob = encodeWav(result.audio, result.sampleRate);
      const wavBlobUrl = URL.createObjectURL(wavBlob);
      const durationSec = result.audio.length / result.sampleRate;

      const clip: TtsClip = {
        id: `tts_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: trimmed,
        engine,
        modelName: engineSpec.name,
        voiceId: engine === 'kokoro' ? selectedVoice.id : 'vits_eng',
        voiceLabel:
          engine === 'kokoro'
            ? `${selectedVoice.name} (${selectedVoice.language.toUpperCase()})`
            : 'MMS-VITS English',
        speed: engine === 'kokoro' ? speed : 1.0,
        sampleRate: result.sampleRate,
        durationSec,
        wavBlobUrl,
        pcmData: result.audio,
        phonemes: result.phonemes,
        createdAt: Date.now(),
        synthesisTimeMs: result.synthesisTimeMs,
      };
      onClipCreated(clip);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Synthesis failed.');
    } finally {
      setIsSynthesizing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Primary Studio Workspace */}
      <div className="lg:col-span-8 space-y-6">
        <div className="border border-slate-200 bg-white rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                Text-to-Speech Synthesis
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                {engineSpec.name} · {engineSpec.architecture} · {engineSpec.license}
              </p>
            </div>

            <div className="flex items-center bg-slate-100 p-1 rounded-lg">
              {(['kokoro', 'vits'] as TtsEngineId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onEngineChange(id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    engine === id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {id === 'kokoro' ? 'Kokoro-82M (28 Voices)' : 'MMS-VITS (Coqui Arch)'}
                </button>
              ))}
            </div>
          </div>

          {/* Sample Presets */}
          <div className="flex flex-wrap items-center gap-2 pt-4 pb-3">
            <span className="text-xs font-medium text-slate-500 mr-1">Samples:</span>
            {TTS_SAMPLE_PROMPTS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onTextChange(preset.text)}
                className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Script Textarea */}
          <div className="mt-1">
            <label htmlFor="tts-script-input" className="sr-only">
              Speech synthesis script
            </label>
            <textarea
              id="tts-script-input"
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              rows={6}
              placeholder="Enter text to synthesize locally into 16-bit PCM WAV audio..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-600 focus:outline-none transition-colors resize-y"
            />
          </div>

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 mt-2">
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              {wordCount} words · {text.length} chars ·{' '}
              {loadedTts[engine] ? 'Model cached in RAM' : `First run downloads ${engineSpec.approxSize}`}
            </div>

            <div className="flex items-center gap-2.5">
              {text.length > 0 && (
                <button
                  type="button"
                  onClick={() => onTextChange('')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={isSynthesizing}
                onClick={handleSynthesize}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isSynthesizing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
                <span>{isSynthesizing ? 'Synthesizing...' : 'Synthesize Speech'}</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="mt-4 px-4 py-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}
        </div>

        {(statusMessage || downloads.length > 0) && isSynthesizing && (
          <ModelDownloadBanner statusMessage={statusMessage} downloads={downloads} />
        )}

        {/* Active Waveform Output */}
        {activeClip ? (
          <div className="space-y-4">
            <WaveformPlayer
              audioUrl={activeClip.wavBlobUrl}
              pcmData={activeClip.pcmData}
              sampleRate={activeClip.sampleRate}
              title={`Rendered Output · ${activeClip.voiceLabel}`}
              subtitle={`${activeClip.modelName} · ${(activeClip.sampleRate / 1000).toFixed(0)} kHz · ${activeClip.durationSec.toFixed(2)}s audio · synthesized in ${activeClip.synthesisTimeMs} ms`}
              downloadFilename={`voxlocal-${activeClip.voiceId}.wav`}
              onRoundtripAction={() => onSendToStt(activeClip)}
              roundtripLabel="Send to Whisper STT"
            />

            {activeClip.phonemes && (
              <div className="border border-slate-200 bg-white rounded-xl px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setShowPhonemes((s) => !s)}
                  className="w-full flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <span>eSpeak-NG IPA Phoneme Sequence</span>
                  {showPhonemes ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>
                {showPhonemes && (
                  <p className="mt-3 pt-3 border-t border-slate-100 text-xs font-mono leading-relaxed text-slate-600 break-words">
                    {activeClip.phonemes}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="border border-slate-200 bg-white rounded-xl p-8 text-center">
            <p className="text-sm font-medium text-slate-800">No synthesized audio yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Choose a voice profile on the right and click Synthesize Speech to generate a local 16-bit PCM WAV recording.
            </p>
          </div>
        )}

        {/* Session Clips Table */}
        {clips.length > 0 && (
          <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Session Clips</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {clips.length} {clips.length === 1 ? 'clip' : 'clips'}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {clips.map((clip) => {
                const isActive = activeClip?.id === clip.id;
                return (
                  <div
                    key={clip.id}
                    className={`flex items-center justify-between gap-4 px-5 py-3 transition-colors ${
                      isActive ? 'bg-indigo-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectClip(clip.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-sm font-medium text-slate-900 truncate">{clip.text}</p>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                        {clip.voiceLabel} · {clip.durationSec.toFixed(1)}s · {clip.synthesisTimeMs} ms
                      </p>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSendToStt(clip)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Transcribe
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteClip(clip.id)}
                        aria-label="Delete clip"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right Configuration Rail */}
      <aside className="lg:col-span-4 border border-slate-200 bg-white rounded-xl p-5 space-y-5">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">Voice & Prosody</h2>
          <p className="text-xs text-slate-500 mt-0.5">{engineSpec.summary}</p>
        </div>

        {/* Speed Control */}
        <div className="space-y-2 pb-4 border-b border-slate-100">
          <div className="flex items-center justify-between">
            <label htmlFor="tts-speed-slider" className="text-xs font-medium text-slate-700">
              Speaking Speed
            </label>
            <span className="text-xs font-mono tabular-nums font-medium text-slate-900">
              {engine === 'kokoro' ? `${speed.toFixed(2)}x` : '1.00x (fixed)'}
            </span>
          </div>
          <input
            id="tts-speed-slider"
            type="range"
            min={0.6}
            max={1.6}
            step={0.05}
            disabled={engine !== 'kokoro'}
            value={engine === 'kokoro' ? speed : 1}
            onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
            className="w-full studio-slider disabled:opacity-40"
          />
          <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
            <span>0.60x</span>
            <span>1.00x</span>
            <span>1.60x</span>
          </div>
        </div>

        {engine === 'kokoro' ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">Voice Profile</span>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {filteredVoices.length} voices
              </span>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg">
                {(['all', 'en-us', 'en-gb'] as const).map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    onClick={() => setAccentFilter(acc)}
                    className={`flex-1 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      accentFilter === acc
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {acc === 'all' ? 'All' : acc === 'en-us' ? 'US' : 'UK'}
                  </button>
                ))}
              </div>
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg">
                {(['all', 'Female', 'Male'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenderFilter(g)}
                    className={`flex-1 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      genderFilter === g
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {g === 'all' ? 'Any' : g}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Voice List */}
            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {filteredVoices.map((voice) => {
                const selected = voice.id === voiceId;
                return (
                  <button
                    key={voice.id}
                    type="button"
                    onClick={() => onVoiceChange(voice.id)}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                      selected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-sm font-medium ${
                          selected ? 'text-indigo-700' : 'text-slate-900'
                        }`}
                      >
                        {voice.name}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        {voice.language === 'en-us' ? 'US' : 'UK'} · {voice.gender} · {voice.grade}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{voice.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="font-medium text-slate-900">VITS Single-Speaker English</div>
              <p className="text-slate-500">
                Uses Meta Massively Multilingual Speech VITS weights matching the Coqui TTS VITS pipeline.
              </p>
              <div className="pt-1 font-mono tabular-nums text-[11px] text-slate-500">
                16,000 Hz · Mono PCM · ~35 MB q8 ONNX
              </div>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
