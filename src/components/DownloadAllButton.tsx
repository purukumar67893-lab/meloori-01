import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Loader2 } from 'lucide-react';
import { useDownloads } from '../lib/downloadContext';
import type { TrackItem } from '../types/music';

interface DownloadAllButtonProps {
  tracks: TrackItem[];
  className?: string;
}

export function DownloadAllButton({ tracks, className = '' }: DownloadAllButtonProps) {
  const {
    downloadedIds,
    activeDownloads,
    eligibilityMap,
    requestEligibility,
    downloadAll,
  } = useDownloads();
  const [batchRunning, setBatchRunning] = useState(false);

  useEffect(() => {
    for (const track of tracks) {
      if (track?.id && !downloadedIds.has(track.id)) {
        requestEligibility(track);
      }
    }
  }, [tracks, downloadedIds, requestEligibility]);

  const eligibleTracks = useMemo(
    () =>
      tracks.filter(
        (t) => t?.id && (downloadedIds.has(t.id) || eligibilityMap[t.id]?.eligible === true)
      ),
    [tracks, downloadedIds, eligibilityMap]
  );

  // Smart rule: hide Download All completely when zero tracks in this list permit downloading
  if (eligibleTracks.length === 0) {
    return null;
  }

  const remainingTracks = eligibleTracks.filter((t) => !downloadedIds.has(t.id));
  const activeCount = eligibleTracks.filter((t) => {
    const st = activeDownloads[t.id]?.status;
    return st === 'checking' || st === 'downloading';
  }).length;

  if (remainingTracks.length === 0) {
    return (
      <div
        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1ED760]/15 border border-[#1ED760]/35 text-xs font-semibold text-[#1ED760] ${className}`}
      >
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>All {eligibleTracks.length} Eligible Saved</span>
      </div>
    );
  }

  const isDownloading = batchRunning || activeCount > 0;

  return (
    <button
      type="button"
      disabled={isDownloading}
      onClick={async () => {
        setBatchRunning(true);
        try {
          await downloadAll(remainingTracks);
        } finally {
          setBatchRunning(false);
        }
      }}
      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-[#1ED760] text-[#F4F4F6] hover:text-black border border-white/15 hover:border-[#1ED760] text-sm font-semibold transition disabled:opacity-70 ${className}`}
    >
      {isDownloading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>Downloading ({remainingTracks.length} left)...</span>
        </>
      ) : (
        <>
          <Download className="w-4 h-4 shrink-0" />
          <span>Download All ({remainingTracks.length})</span>
        </>
      )}
    </button>
  );
}
