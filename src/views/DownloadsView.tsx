import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileDown,
  HardDrive,
  Music2,
  Pause,
  Play,
  Search,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { ytMusicApi } from '../lib/api';
import { useDownloads } from '../lib/downloadContext';
import { formatBytes } from '../lib/downloadsDb';
import type {
  DownloadCatalogResponse,
  DownloadCategory,
  MediaCardItem,
  TrackItem,
  ViewRoute,
} from '../types/music';
import { Artwork } from '../components/Artwork';
import { DownloadAllButton } from '../components/DownloadAllButton';
import { DownloadTrackButton } from '../components/DownloadTrackButton';
import { MediaCard } from '../components/MediaCard';

interface DownloadsViewProps {
  initialCategory?: DownloadCategory;
  currentTrack: TrackItem | null;
  isPlaying: boolean;
  onPlayTrack: (track: TrackItem, queue?: TrackItem[]) => void;
  onNavigate: (route: ViewRoute) => void;
}

const CATEGORY_OPTIONS: Array<{ id: DownloadCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'song', label: 'Songs' },
  { id: 'phonk', label: 'Phonk' },
  { id: 'podcast', label: 'Podcasts' },
  { id: 'audiobook', label: 'Audiobooks' },
];

type SortMode = 'newest' | 'title' | 'size';

export function DownloadsView({
  initialCategory = 'all',
  currentTrack,
  isPlaying,
  onPlayTrack,
  onNavigate,
}: DownloadsViewProps) {
  const {
    downloadedTracks,
    totalStorageBytes,
    activeDownloads,
    removeDownload,
    clearDownloads,
    saveOfflineCopyToDevice,
    toPlayableTrack,
  } = useDownloads();

  const [category, setCategory] = useState<DownloadCategory>(initialCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [confirmClear, setConfirmClear] = useState(false);

  const [catalog, setCatalog] = useState<DownloadCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    setCatalogLoading(true);
    ytMusicApi
      .getDownloadCatalog(category, catalogQuery)
      .then((res) => {
        if (!cancelled) setCatalog(res);
      })
      .catch(() => {
        if (!cancelled) setCatalog(null);
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category, catalogQuery, isOnline]);

  const filteredSaved = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = downloadedTracks.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.artist.toLowerCase().includes(q) ||
        item.format.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'title') return a.title.localeCompare(b.title);
      if (sortMode === 'size') return b.sizeBytes - a.sizeBytes;
      return new Date(b.downloadedAt).getTime() - new Date(a.downloadedAt).getTime();
    });
  }, [downloadedTracks, category, searchQuery, sortMode]);

  const playableSavedQueue = useMemo(
    () => filteredSaved.map((m) => toPlayableTrack(m)),
    [filteredSaved, toPlayableTrack]
  );

  const activeList = useMemo(() => Object.values(activeDownloads), [activeDownloads]);

  return (
    <div className="space-y-8 pb-8">
      {/* Header */}
      <section className="rounded-2xl bg-gradient-to-br from-[#13261b] via-[#141418] to-[#111115] border border-white/10 p-5 md:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#1ED760]">
              <HardDrive className="w-3.5 h-3.5" />
              <span>Smart Offline Library</span>
              {!isOnline && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-amber-300">
                  <WifiOff className="w-3 h-3" />
                  Offline Mode
                </span>
              )}
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
              Download Library
            </h1>
            <p className="text-sm text-[#A1A1AA] max-w-2xl">
              Play verified downloaded audio offline on mobile and desktop. Songs only show a download option when a real, permitted audio file passes live availability checks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl bg-black/45 border border-white/10 px-4 py-2.5">
              <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Saved Tracks</div>
              <div className="text-lg font-bold text-white tabular-nums">
                {downloadedTracks.length}
              </div>
            </div>
            <div className="rounded-xl bg-black/45 border border-white/10 px-4 py-2.5">
              <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Offline Storage</div>
              <div className="text-lg font-bold text-[#1ED760] tabular-nums">
                {formatBytes(totalStorageBytes)}
              </div>
            </div>
            {playableSavedQueue.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(playableSavedQueue[0], playableSavedQueue)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#1ED760] hover:bg-[#3be477] text-black font-semibold text-sm transition"
              >
                <Play className="w-4 h-4 fill-black" />
                <span>Play Offline</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Category Filter + Search / Sort Controls */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORY_OPTIONS.map((opt) => {
            const selected = category === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategory(opt.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition border ${
                  selected
                    ? 'bg-[#1ED760] text-black border-[#1ED760]'
                    : 'bg-[#141418] text-[#D4D4D8] border-white/10 hover:border-white/25 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter saved downloads..."
              className="w-full sm:w-56 pl-9 pr-3 py-2 rounded-lg bg-[#141418] border border-white/10 focus:border-[#1ED760] text-xs text-white placeholder-[#71717A] outline-none"
            />
          </div>

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort downloads"
            className="px-3 py-2 rounded-lg bg-[#141418] border border-white/10 text-xs text-[#E4E4E7] outline-none"
          >
            <option value="newest">Newest First</option>
            <option value="title">Title A–Z</option>
            <option value="size">Largest File</option>
          </select>

          {downloadedTracks.length > 0 && (
            confirmClear ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    await clearDownloads();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition"
                >
                  Confirm Delete All
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-[#D4D4D8]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#141418] hover:bg-red-500/15 border border-white/10 hover:border-red-500/35 text-xs font-medium text-[#A1A1AA] hover:text-red-300 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete All</span>
              </button>
            )
          )}
        </div>
      </section>

      {/* Active Downloads / Failures */}
      {activeList.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-white">Active Transfers</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeList.map((item) => (
              <div
                key={item.trackId}
                className="flex items-center justify-between gap-3 rounded-xl bg-[#141418] border border-white/10 p-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Artwork
                    src={item.track.thumbnail}
                    alt={item.title}
                    className="w-11 h-11 rounded-lg shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{item.title}</div>
                    <div className="text-xs text-[#A1A1AA] truncate">
                      {item.status === 'error'
                        ? item.error || 'Download failed'
                        : item.status === 'checking'
                          ? 'Checking audio availability...'
                          : `Downloading ${item.progress}%${
                              item.totalBytes ? ` · ${formatBytes(item.totalBytes)}` : ''
                            }`}
                    </div>
                  </div>
                </div>
                <DownloadTrackButton track={item.track} variant="button" />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Saved Offline Library */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Saved Offline Tracks</h2>
          <span className="text-xs text-[#A1A1AA]">
            {filteredSaved.length} {filteredSaved.length === 1 ? 'track' : 'tracks'}
          </span>
        </div>

        {filteredSaved.length === 0 ? (
          <div className="rounded-2xl bg-[#141418] border border-white/10 p-8 text-center space-y-2">
            <Music2 className="w-9 h-9 text-[#52525B] mx-auto" />
            <div className="text-base font-semibold text-white">
              {downloadedTracks.length === 0
                ? 'No downloaded audio saved yet'
                : 'No saved downloads match this filter'}
            </div>
            <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
              Use the Discover section below—or any verified Download button across Meloori—to save complete MP3/M4A files for offline playback.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/5 rounded-2xl bg-[#141418] border border-white/10 overflow-hidden">
            {filteredSaved.map((meta, idx) => {
              const playable = playableSavedQueue[idx];
              const isCurrent = currentTrack?.id === meta.id;
              return (
                <div
                  key={meta.id}
                  onClick={() => onPlayTrack(playable, playableSavedQueue)}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.04] cursor-pointer transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayTrack(playable, playableSavedQueue);
                      }}
                      aria-label={isCurrent && isPlaying ? `Pause ${meta.title}` : `Play ${meta.title}`}
                      className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 group"
                    >
                      <Artwork src={meta.thumbnail} alt={meta.title} className="w-full h-full" />
                      <div
                        className={`absolute inset-0 flex items-center justify-center bg-black/55 transition ${
                          isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {isCurrent && isPlaying ? (
                          <Pause className="w-5 h-5 text-[#1ED760] fill-[#1ED760]" />
                        ) : (
                          <Play className="w-5 h-5 text-white fill-white" />
                        )}
                      </div>
                    </button>

                    <div className="min-w-0">
                      <div
                        className={`text-sm font-semibold truncate ${
                          isCurrent ? 'text-[#1ED760]' : 'text-white'
                        }`}
                      >
                        {meta.title}
                      </div>
                      <div className="text-xs text-[#A1A1AA] truncate">
                        {meta.artist}
                        {meta.duration ? ` · ${meta.duration}` : ''}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-[#71717A]">
                        <span className="inline-flex items-center gap-1 text-[#1ED760] font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          Offline Ready
                        </span>
                        <span>· {meta.format.toUpperCase()}</span>
                        <span>· {formatBytes(meta.sizeBytes)}</span>
                        <span className="hidden md:inline">· {meta.licenseLabel}</span>
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-2 shrink-0 self-end sm:self-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => void saveOfflineCopyToDevice(meta.id)}
                      title="Save audio file to device"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-medium text-[#E4E4E7] transition"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>Save File</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeDownload(meta.id)}
                      title="Remove from Download Library"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-red-500/15 border border-white/10 hover:border-red-500/35 text-xs font-medium text-[#A1A1AA] hover:text-red-300 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Discover Verified Downloadable Catalog */}
      {isOnline && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1ED760]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Verified Downloadable Audio</span>
              </div>
              <h2 className="text-lg font-bold text-white">
                Browse Legal Downloadable Music, Podcasts & Audiobooks
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                  placeholder="Search open downloads..."
                  className="w-48 sm:w-56 pl-9 pr-3 py-1.5 rounded-lg bg-[#141418] border border-white/10 focus:border-[#1ED760] text-xs text-white placeholder-[#71717A] outline-none"
                />
              </div>
              {catalog?.tracks && catalog.tracks.length > 0 && (
                <DownloadAllButton tracks={catalog.tracks} />
              )}
            </div>
          </div>

          {catalogLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 animate-pulse">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-16 rounded-xl bg-[#141418]" />
              ))}
            </div>
          ) : catalog && catalog.tracks.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {catalog.tracks.map((track) => {
                const isCurrent = currentTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    onClick={() => onPlayTrack(track, catalog.tracks)}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#141418] hover:bg-[#1a1a20] border border-white/10 p-3 cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0">
                        <Artwork src={track.thumbnail} alt={track.title} className="w-full h-full" />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                          {isCurrent && isPlaying ? (
                            <Pause className="w-4 h-4 text-[#1ED760] fill-[#1ED760]" />
                          ) : (
                            <Play className="w-4 h-4 text-white fill-white" />
                          )}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold truncate ${
                            isCurrent ? 'text-[#1ED760]' : 'text-white'
                          }`}
                        >
                          {track.title}
                        </div>
                        <div className="text-xs text-[#A1A1AA] truncate">
                          {track.artists.map((a) => a.name).join(', ')}
                          {track.duration ? ` · ${track.duration}` : ''}
                        </div>
                        <div className="text-[11px] text-[#71717A] truncate">
                          {(track.audioFormat || 'MP3').toUpperCase()}
                          {track.fileSizeBytes ? ` · ${formatBytes(track.fileSizeBytes)}` : ''}
                          {track.licenseLabel ? ` · ${track.licenseLabel}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                      <DownloadTrackButton track={track} variant="button" />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-[#141418] border border-white/10 p-6 text-center text-xs text-[#A1A1AA]">
              <Download className="w-6 h-6 text-[#52525B] mx-auto mb-2" />
              No verified downloadable tracks matched that search right now.
            </div>
          )}

          {catalog && catalog.collections.length > 0 && (
            <div className="space-y-3 pt-2">
              <h3 className="text-base font-bold text-white">Downloadable Albums & Podcast Shows</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {catalog.collections.map((card) => (
                  <MediaCard key={card.id} item={card} onNavigate={onNavigate} />
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
