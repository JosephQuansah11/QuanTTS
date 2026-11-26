import { TranscriptChunk } from '../types/speech';

/**
 * Encodes mono Float32Array PCM samples [-1, 1] into a standard 16-bit PCM WAV Blob.
 */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Decodes any browser-supported audio file/recording (WAV, MP3, WebM, OGG, M4A, FLAC)
 * and resamples it to 16,000 Hz mono Float32Array required by Whisper.
 */
export async function decodeAudioToMono16k(
  arrayBuffer: ArrayBuffer
): Promise<{ samples: Float32Array; durationSec: number; previewBlobUrl: string }> {
  const tempCtx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    await tempCtx.close();
  }

  const targetRate = 16000;
  const targetLength = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const offlineCtx = new OfflineAudioContext(1, targetLength, targetRate);

  // Mix down multi-channel audio cleanly to mono
  const monoBuffer = offlineCtx.createBuffer(1, decoded.length, decoded.sampleRate);
  const monoChannel = monoBuffer.getChannelData(0);
  const channelCount = decoded.numberOfChannels;

  for (let ch = 0; ch < channelCount; ch++) {
    const channelData = decoded.getChannelData(ch);
    for (let i = 0; i < decoded.length; i++) {
      monoChannel[i] += channelData[i] / channelCount;
    }
  }

  const source = offlineCtx.createBufferSource();
  source.buffer = monoBuffer;
  source.connect(offlineCtx.destination);
  source.start(0);

  const rendered = await offlineCtx.startRendering();
  const samples = rendered.getChannelData(0).slice();
  const wavBlob = encodeWav(samples, targetRate);

  return {
    samples,
    durationSec: decoded.duration,
    previewBlobUrl: URL.createObjectURL(wavBlob),
  };
}

/**
 * Resamples an arbitrary sample rate mono Float32Array to 16,000 Hz for Whisper roundtrips.
 */
export async function resampleMonoTo16k(
  samples: Float32Array,
  sourceRate: number
): Promise<Float32Array> {
  if (sourceRate === 16000) {
    return samples;
  }
  const durationSec = samples.length / sourceRate;
  const targetLength = Math.max(1, Math.ceil(durationSec * 16000));
  const offlineCtx = new OfflineAudioContext(1, targetLength, 16000);
  const buffer = offlineCtx.createBuffer(1, samples.length, sourceRate);
  buffer.getChannelData(0).set(samples);

  const src = offlineCtx.createBufferSource();
  src.buffer = buffer;
  src.connect(offlineCtx.destination);
  src.start(0);

  const rendered = await offlineCtx.startRendering();
  return rendered.getChannelData(0).slice();
}

export function computeWaveformPeaks(samples: Float32Array, barCount = 96): number[] {
  if (!samples || samples.length === 0) {
    return new Array(barCount).fill(0.08);
  }
  const blockSize = Math.max(1, Math.floor(samples.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > peak) peak = abs;
    }
    if (peak > maxPeak) maxPeak = peak;
    peaks.push(peak);
  }

  return peaks.map((p) => Math.max(0.06, Math.min(1, p / maxPeak)));
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe % 1) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function formatSrt(chunks: TranscriptChunk[]): string {
  if (chunks.length === 0) return '';
  return chunks
    .map((chunk, idx) => {
      const start = chunk.timestamp[0] ?? 0;
      const end = chunk.timestamp[1] ?? start + 2.5;
      return `${idx + 1}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${chunk.text.trim()}\n`;
    })
    .join('\n');
}
