import { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileDown,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useDownloads } from '../lib/downloadContext';
import type { TrackItem } from '../types/music';

interface DownloadTrackButtonProps {
  track: TrackItem;
  variant?: 'icon' | 'button' | 'full';
  className?: string;
}

export function DownloadTrackButton({
  track,
  variant = 'icon',
  className = '',
}: DownloadTrackButtonProps) {
  const {
    downloadedIds,
    activeDownloads,
    getEligibility,
    requestEligibility,
    startDownload,
    cancelDownload,
    retryDownload,
    removeDownload,
    saveOfflineCopyToDevice,
  } = useDownloads();

  const isSaved = downloadedIds.has(track.id);
  const active = activeDownloads[track.id];
  const eligibility = getEligibility(track.id);

  useEffect(() => {
    if (!isSaved && track.id) {
      requestEligibility(track);
    }
  }, [isSaved, track, requestEligibility]);

  // Show active progress even if eligibility state is transitioning
  if (active && (active.status === 'checking' || active.status === 'downloading')) {
    return (
      <div
        className={`inline-flex items-center gap-1.5 rounded-lg bg-[#1ED760]/15 border border-[#1ED760]/35 px-2.5 py-1 text-xs font-medium text-[#1ED760] ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span className="tabular-nums">
          {active.status === 'checking' ? 'Verifying...' : `${active.progress}%`}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            cancelDownload(track.id);
          }}
          aria-label="Cancel download"
          title="Cancel download"
          className="ml-0.5 p-0.5 rounded hover:bg-white/10 text-[#F4F4F6]/80 hover:text-white transition"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Show clear error + retry when a download attempt failed
  if (active && active.status === 'error') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 rounded-lg bg-red-500/15 border border-red-500/35 px-2.5 py-1 text-xs text-red-300 ${className}`}
        onClick={(e) => e.stopPropagation()}
        title={active.error || 'Download failed'}
      >
        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-400" />
        <span className="truncate max-w-[140px]">
          {variant === 'icon' ? 'Failed' : active.error || 'Download failed'}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void retryDownload(track.id);
          }}
          aria-label="Retry download"
          title="Retry download"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/20 hover:bg-red-500/35 text-red-200 font-medium transition"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  // Saved offline state
  if (isSaved) {
    if (variant === 'icon') {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void saveOfflineCopyToDevice(track.id);
          }}
          aria-label="Saved offline — click to save audio file to device"
          title="Saved offline · Click to save audio file"
          className={`p-1.5 rounded-md text-[#1ED760] hover:bg-[#1ED760]/15 transition ${className}`}
        >
          <CheckCircle2 className="w-4 h-4" />
        </button>
      );
    }

    if (variant === 'button') {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void saveOfflineCopyToDevice(track.id);
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1ED760]/15 border border-[#1ED760]/35 text-[#1ED760] hover:bg-[#1ED760]/25 text-xs font-semibold transition ${className}`}
          title="Saved in Download Library · Click to save file to device"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Saved</span>
        </button>
      );
    }

    return (
      <div
        className={`inline-flex flex-wrap items-center gap-2 ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => void saveOfflineCopyToDevice(track.id)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1ED760]/15 border border-[#1ED760]/40 text-[#1ED760] hover:bg-[#1ED760]/25 text-xs font-semibold transition"
        >
          <FileDown className="w-4 h-4" />
          <span>Save Audio File</span>
        </button>
        <button
          type="button"
          onClick={() => void removeDownload(track.id)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/5 hover:bg-red-500/15 border border-white/10 hover:border-red-500/35 text-xs font-medium text-[#A1A1AA] hover:text-red-300 transition"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Remove Download</span>
        </button>
      </div>
    );
  }

  // Smart rule: hide Download button completely unless verified eligible
  if (!eligibility?.eligible) {
    return null;
  }

  const fmtUpper = (eligibility.format || track.audioFormat || 'MP3').toUpperCase();

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void startDownload(track);
        }}
        aria-label={`Download ${track.title} (${fmtUpper})`}
        title={`Download ${fmtUpper} · ${eligibility.licenseLabel}`}
        className={`p-1.5 rounded-md text-[#A1A1AA] hover:text-[#1ED760] hover:bg-white/10 transition ${className}`}
      >
        <Download className="w-4 h-4" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void startDownload(track, variant === 'full');
      }}
      title={`${eligibility.licenseLabel} · Verified ${fmtUpper}`}
      className={`inline-flex items-center gap-2 rounded-lg font-semibold transition ${
        variant === 'full'
          ? 'px-4 py-2 text-sm bg-white/10 hover:bg-[#1ED760] text-[#F4F4F6] hover:text-black border border-white/15 hover:border-[#1ED760]'
          : 'px-3 py-1.5 text-xs bg-white/10 hover:bg-[#1ED760] text-[#F4F4F6] hover:text-black border border-white/10 hover:border-[#1ED760]'
      } ${className}`}
    >
      <Download className={variant === 'full' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      <span>Download {fmtUpper}</span>
    </button>
  );
}
