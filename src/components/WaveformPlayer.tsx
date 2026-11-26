import { Download, Pause, Play, ArrowRightLeft } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { computeWaveformPeaks, formatTimecode } from '../utils/audio';

interface WaveformPlayerProps {
  audioUrl: string;
  pcmData?: Float32Array;
  sampleRate?: number;
  title?: string;
  subtitle?: string;
  downloadFilename?: string;
  seekToSec?: number | null;
  onRoundtripAction?: () => void;
  roundtripLabel?: string;
}

export function WaveformPlayer({
  audioUrl,
  pcmData,
  title,
  subtitle,
  downloadFilename = 'voxlocal-audio.wav',
  seekToSec,
  onRoundtripAction,
  roundtripLabel,
}: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  const peaks = useMemo(() => {
    if (pcmData && pcmData.length > 0) {
      return computeWaveformPeaks(pcmData, 88);
    }
    return new Array(88).fill(0.18);
  }, [pcmData]);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.load();
    }
  }, [audioUrl]);

  useEffect(() => {
    if (typeof seekToSec === 'number' && audioRef.current) {
      audioRef.current.currentTime = seekToSec;
      setCurrentTime(seekToSec);
      audioRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  }, [seekToSec]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleSeek = (ratio: number) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    const next = Math.max(0, Math.min(duration, ratio * duration));
    el.currentTime = next;
    setCurrentTime(next);
  };

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="border border-slate-200 bg-white rounded-xl p-5">
      <audio
        ref={audioRef}
        src={audioUrl}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => setIsPlaying(false)}
      />

      {(title || subtitle) && (
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 mb-4 border-b border-slate-100">
          <div>
            {title && <h3 className="text-sm font-semibold text-slate-900">{title}</h3>}
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{subtitle}</p>}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600">
            {formatTimecode(currentTime)} / {formatTimecode(duration)}
          </div>
        </div>
      )}

      {/* Interactive Waveform Scrubbing Canvas */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Audio waveform scrubber"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration * 10) / 10}
        aria-valuenow={Math.round(currentTime * 10) / 10}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = (e.clientX - rect.left) / rect.width;
          handleSeek(ratio);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') handleSeek(progressRatio + 0.05);
          if (e.key === 'ArrowLeft') handleSeek(progressRatio - 0.05);
          if (e.key === ' ') {
            e.preventDefault();
            togglePlay();
          }
        }}
        className="relative h-20 flex items-center gap-[3px] px-2 py-2 bg-slate-50 border border-slate-200/80 rounded-lg cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        {peaks.map((peak, index) => {
          const barRatio = index / peaks.length;
          const active = barRatio <= progressRatio;
          return (
            <div
              key={index}
              className={`flex-1 rounded-full transition-colors duration-150 ${
                active ? 'bg-indigo-600' : 'bg-slate-300'
              }`}
              style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
            />
          );
        })}
      </div>

      {/* Transport Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={togglePlay}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{isPlaying ? 'Pause' : 'Play Audio'}</span>
          </button>

          <div className="flex items-center bg-slate-100 p-1 rounded-lg">
            {[1, 1.25, 1.5].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  playbackRate === rate
                    ? 'bg-white text-slate-900 shadow-xs font-medium'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onRoundtripAction && roundtripLabel && (
            <button
              type="button"
              onClick={onRoundtripAction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>{roundtripLabel}</span>
            </button>
          )}
          <a
            href={audioUrl}
            download={downloadFilename}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download WAV</span>
          </a>
        </div>
      </div>
    </div>
  );
}
