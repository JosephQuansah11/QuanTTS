import { useCallback, useState } from 'react';
import { ModelDownloadBanner } from './components/ModelDownloadBanner';
import { ModelsAndCliView } from './components/ModelsAndCliView';
import { SttStudio } from './components/SttStudio';
import { TtsStudio } from './components/TtsStudio';
import { TTS_SAMPLE_PROMPTS } from './constants/models';
import { useSpeechWorker } from './hooks/useSpeechWorker';
import type {
  SttModelId,
  SttResult,
  TtsClip,
  TtsEngineId,
  WorkspaceTab,
} from './types/speech';

const NAV_ITEMS: { id: WorkspaceTab; label: string }[] = [
  { id: 'tts', label: 'Text to Speech' },
  { id: 'stt', label: 'Speech to Text' },
  { id: 'models', label: 'Models & Cache' },
  { id: 'cli', label: 'Python CLI' },
];

export default function App() {
  const {
    webGpuSupported,
    device,
    setDevice,
    statusMessage,
    downloads,
    loadedTts,
    loadedStt,
    loadTtsEngine,
    synthesizeSpeech,
    loadSttModel,
    transcribeAudio,
  } = useSpeechWorker();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('tts');

  // TTS state
  const [ttsText, setTtsText] = useState(TTS_SAMPLE_PROMPTS[0].text);
  const [ttsEngine, setTtsEngine] = useState<TtsEngineId>('kokoro');
  const [voiceId, setVoiceId] = useState('af_heart');
  const [speed, setSpeed] = useState(1.0);
  const [ttsClips, setTtsClips] = useState<TtsClip[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

  // STT state
  const [sttModelId, setSttModelId] = useState<SttModelId>('onnx-community/whisper-tiny.en');
  const [whisperLanguage, setWhisperLanguage] = useState('english');
  const [sttResults, setSttResults] = useState<SttResult[]>([]);
  const [activeResultId, setActiveResultId] = useState<string | null>(null);
  const [pendingRoundtripClip, setPendingRoundtripClip] = useState<TtsClip | null>(null);

  const [isPreloading, setIsPreloading] = useState(false);

  const handleClipCreated = useCallback((clip: TtsClip) => {
    setTtsClips((prev) => [clip, ...prev]);
    setActiveClipId(clip.id);
  }, []);

  const handleDeleteClip = useCallback(
    (id: string) => {
      setTtsClips((prev) => {
        const target = prev.find((c) => c.id === id);
        if (target) {
          URL.revokeObjectURL(target.wavBlobUrl);
        }
        const remaining = prev.filter((c) => c.id !== id);
        if (activeClipId === id) {
          setActiveClipId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
    },
    [activeClipId]
  );

  const handleSendToStt = useCallback((clip: TtsClip) => {
    setPendingRoundtripClip(clip);
    setActiveTab('stt');
  }, []);

  const handleConsumeRoundtrip = useCallback(() => {
    setPendingRoundtripClip(null);
  }, []);

  const handleResultCreated = useCallback((result: SttResult) => {
    setSttResults((prev) => [result, ...prev]);
    setActiveResultId(result.id);
  }, []);

  const handleSendTextToTts = useCallback((text: string) => {
    setTtsText(text);
    setActiveTab('tts');
  }, []);

  const synthesizeSampleForStt = useCallback(
    async (sampleText: string) => {
      const res = await synthesizeSpeech({
        engine: 'vits',
        text: sampleText,
        voice: 'vits_eng',
        speed: 1.0,
      });
      return { audio: res.audio, sampleRate: res.sampleRate };
    },
    [synthesizeSpeech]
  );

  const handlePreloadActiveEngines = async () => {
    if (isPreloading) return;
    setIsPreloading(true);
    try {
      if (!loadedTts[ttsEngine]) {
        await loadTtsEngine(ttsEngine);
      }
      if (!loadedStt[sttModelId]) {
        await loadSttModel(sttModelId);
      }
    } catch {
      // Errors surface inside studio or models view
    } finally {
      setIsPreloading(false);
    }
  };

  const bothReady = Boolean(loadedTts[ttsEngine] && loadedStt[sttModelId]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('tts');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            VoxLocal
          </a>

          {/* Zone 2: Concise single-line nav links */}
          <nav
            aria-label="Workspace views"
            className="flex items-center gap-6 overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-indigo-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0 hidden sm:block">
            <button
              type="button"
              disabled={isPreloading || bothReady}
              onClick={handlePreloadActiveEngines}
              className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                bothReady
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                  : 'bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer'
              }`}
            >
              {bothReady
                ? 'Engines Ready'
                : isPreloading
                  ? 'Loading Weights...'
                  : 'Preload Engines'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-6 py-8 space-y-6">
        {(activeTab === 'models' || isPreloading) && (statusMessage || downloads.length > 0) && (
          <ModelDownloadBanner statusMessage={statusMessage} downloads={downloads} />
        )}

        {activeTab === 'tts' && (
          <TtsStudio
            text={ttsText}
            onTextChange={setTtsText}
            engine={ttsEngine}
            onEngineChange={setTtsEngine}
            voiceId={voiceId}
            onVoiceChange={setVoiceId}
            speed={speed}
            onSpeedChange={setSpeed}
            clips={ttsClips}
            activeClipId={activeClipId}
            onSelectClip={setActiveClipId}
            onClipCreated={handleClipCreated}
            onDeleteClip={handleDeleteClip}
            onSendToStt={handleSendToStt}
            synthesizeSpeech={synthesizeSpeech}
            loadedTts={loadedTts}
            statusMessage={statusMessage}
            downloads={downloads}
          />
        )}

        {activeTab === 'stt' && (
          <SttStudio
            modelId={sttModelId}
            onModelChange={setSttModelId}
            language={whisperLanguage}
            onLanguageChange={setWhisperLanguage}
            results={sttResults}
            activeResultId={activeResultId}
            onSelectResult={setActiveResultId}
            onResultCreated={handleResultCreated}
            pendingRoundtripClip={pendingRoundtripClip}
            onConsumeRoundtripClip={handleConsumeRoundtrip}
            onSendTextToTts={handleSendTextToTts}
            transcribeAudio={transcribeAudio}
            synthesizeSampleForStt={synthesizeSampleForStt}
            loadedStt={loadedStt}
            statusMessage={statusMessage}
            downloads={downloads}
          />
        )}

        {(activeTab === 'models' || activeTab === 'cli') && (
          <ModelsAndCliView
            mode={activeTab}
            device={device}
            webGpuSupported={webGpuSupported}
            onDeviceChange={setDevice}
            loadedTts={loadedTts}
            loadedStt={loadedStt}
            onPreloadTts={loadTtsEngine}
            onPreloadStt={loadSttModel}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1360px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            VoxLocal · Local ONNX inference via Kokoro-82M, MMS-VITS, and OpenAI Whisper
          </span>
          <span className="font-mono tabular-nums">
            Zero cloud APIs · Audio stays on your device
          </span>
        </div>
      </footer>
    </div>
  );
}
