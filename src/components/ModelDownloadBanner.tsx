import type { DownloadProgressItem } from '../types/speech';
import { formatBytes } from '../utils/audio';

interface ModelDownloadBannerProps {
  statusMessage: string;
  downloads: DownloadProgressItem[];
}

export function ModelDownloadBanner({ statusMessage, downloads }: ModelDownloadBannerProps) {
  if (!statusMessage && downloads.length === 0) return null;

  const activeItems = downloads.filter((d) => d.status !== 'ready');

  return (
    <div className="border border-slate-200 bg-white rounded-xl p-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-medium text-slate-900">
          {statusMessage || 'Downloading open-source model weights to local browser cache...'}
        </p>
        {activeItems.length > 0 && (
          <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
            {activeItems.filter((i) => i.progress >= 99.5).length} / {activeItems.length} files
          </span>
        )}
      </div>

      {activeItems.length > 0 && (
        <div className="mt-3 space-y-2">
          {activeItems.slice(0, 4).map((item) => {
            const filename = item.file.split('/').pop() || item.file;
            const pct = Math.round(item.progress);
            return (
              <div key={item.file} className="space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-600 font-mono tabular-nums">
                  <span className="truncate max-w-[320px]">{filename}</span>
                  <span>
                    {item.total ? `${formatBytes(item.loaded || 0)} / ${formatBytes(item.total)} · ` : ''}
                    {pct}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 transition-[width] duration-150"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
