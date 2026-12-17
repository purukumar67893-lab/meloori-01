import { useEffect, useState } from 'react';
import { Flame, Headphones, Loader2, Play, RefreshCw, Sparkles } from 'lucide-react';
import { ytMusicApi } from '../lib/api';
import type { PhonkHubResponse, PhonkSubgenreMeta, TrackItem, UserPlaylist, ViewRoute } from '../types/music';
import { DownloadAllButton } from '../components/DownloadAllButton';
import { MediaCard } from '../components/MediaCard';
import { TrackRow } from '../components/TrackRow';

interface PhonkViewProps {
  initialSubgenre?: string;
  currentTrack: TrackItem | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  userPlaylists: UserPlaylist[];
  onPlayTrack: (track: TrackItem, queue?: TrackItem[]) => void;
  onToggleLike: (track: TrackItem) => void;
  onAddToQueue: (track: TrackItem) => void;
  onAddToPlaylist: (playlistId: string, track: TrackItem) => void;
  onCreatePlaylistWithTrack: (track: TrackItem) => void;
  onNavigate: (route: ViewRoute) => void;
}

const FALLBACK_SUBGENRES: PhonkSubgenreMeta[] = [
  { slug: 'brazilian-phonk', name: 'Brazilian Phonk', bpmRange: '130–160 BPM', description: 'Heavy Brazilian funk basslines and distorted cowbells.', accent: '#FF4D6D' },
  { slug: 'drift-phonk', name: 'Drift Phonk', bpmRange: '135–155 BPM', description: 'High-octane 808 cowbells built for midnight drives.', accent: '#FF5E3A' },
  { slug: 'aggressive-phonk', name: 'Aggressive Phonk', bpmRange: '140–170 BPM', description: 'Hard-hitting gym and high-intensity phonk.', accent: '#EF4444' },
  { slug: 'memphis-phonk', name: 'Memphis Phonk', bpmRange: '115–140 BPM', description: 'Lo-fi tape grit and classic 90s Memphis cadence.', accent: '#A855F7' },
  { slug: 'dark-phonk', name: 'Dark Phonk', bpmRange: '125–150 BPM', description: 'Brooding sub-bass and eerie nocturnal textures.', accent: '#6366F1' },
  { slug: 'atmospheric-phonk', name: 'Atmospheric Phonk', bpmRange: '110–135 BPM', description: 'Dreamy synthwave-infused ambient phonk.', accent: '#38BDF8' },
  { slug: 'workout-phonk', name: 'Workout Phonk', bpmRange: '140–175 BPM', description: 'Relentless PR-setting bass and adrenaline drops.', accent: '#1ED760' },
  { slug: 'night-drive-phonk', name: 'Night Drive Phonk', bpmRange: '120–145 BPM', description: 'Neon highway cruisers and crisp 808 grooves.', accent: '#EC4899' },
  { slug: 'slowed-phonk', name: 'Slowed Phonk', bpmRange: '90–115 BPM', description: 'Pitch-dropped, reverb-drenched late-night phonk.', accent: '#8B5CF6' },
  { slug: 'viral-phonk', name: 'Viral Phonk', bpmRange: '130–160 BPM', description: 'Trending phonk edits and chart-topping remixes.', accent: '#F59E0B' },
];

export function PhonkView({
  initialSubgenre = 'brazilian-phonk',
  currentTrack,
  isPlaying,
  likedIds,
  userPlaylists,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onNavigate,
}: PhonkViewProps) {
  const [selectedSlug, setSelectedSlug] = useState(initialSubgenre || 'brazilian-phonk');
  const [data, setData] = useState<PhonkHubResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (initialSubgenre) {
      setSelectedSlug(initialSubgenre);
    }
  }, [initialSubgenre]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    ytMusicApi
      .getPhonkHub(selectedSlug)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load Phonk hub');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSlug, retryNonce]);

  const handleLoadMore = async () => {
    if (!data?.nextToken || loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await ytMusicApi.searchMore(data.nextToken, 'song');
      setData((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.tracks.map((t) => t.id));
        const fresh = more.tracks.filter((t) => !existingIds.has(t.id));
        return {
          ...prev,
          tracks: [...prev.tracks, ...fresh],
          nextToken: more.nextToken,
        };
      });
    } finally {
      setLoadingMore(false);
    }
  };

  const subgenres: PhonkSubgenreMeta[] = data?.subgenres?.length ? data.subgenres : FALLBACK_SUBGENRES;
  const activeSlug = data?.activeSubgenre || selectedSlug;
  const activeMeta: PhonkSubgenreMeta =
    subgenres.find((s) => s.slug === activeSlug) ||
    subgenres.find((s) => s.slug === selectedSlug) ||
    FALLBACK_SUBGENRES[0];

  const allPlayableTracks = [
    ...(data?.tracks || []),
    ...(data?.royaltyFreeTracks || []),
  ];

  return (
    <div className="space-y-8 pb-8">
      {/* Hero Banner */}
      <section
        aria-labelledby="phonk-hub-title"
        className="rounded-2xl bg-gradient-to-br from-[#2B0C18] via-[#171219] to-[#0D0D12] border border-white/[0.08] p-5 sm:p-7 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FF4D6D]">
              <Flame className="w-4 h-4" aria-hidden="true" />
              <span>Dedicated Phonk Station · {activeMeta.bpmRange}</span>
            </div>
            <h1 id="phonk-hub-title" className="font-display text-2xl sm:text-4xl font-bold text-white tracking-tight">
              {activeMeta.name}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              {activeMeta.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {allPlayableTracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(allPlayableTracks[0], allPlayableTracks)}
                className="h-10 px-5 rounded-full bg-[#1ED760] hover:bg-[#1FDF64] text-black text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-black" aria-hidden="true" />
                <span>Play {activeMeta.name}</span>
              </button>
            )}
          </div>
        </div>

        {/* 10 Phonk Subgenre Selector Strip */}
        <div
          role="tablist"
          aria-label="Phonk subgenres"
          className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar -mx-1 px-1"
        >
          {subgenres.map((sub) => {
            const active = sub.slug === activeMeta.slug;
            return (
              <button
                key={sub.slug}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedSlug(sub.slug);
                  onNavigate({ view: 'phonk', subgenre: sub.slug });
                }}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1ED760] text-black'
                    : 'bg-white/[0.08] text-zinc-200 hover:bg-white/[0.15]'
                }`}
              >
                {sub.name}
              </button>
            );
          })}
        </div>
      </section>

      {loading && !data && (
        <div className="space-y-4 animate-pulse">
          <div className="h-6 w-48 rounded bg-[#141418]" />
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-[#141418]" />
            ))}
          </div>
        </div>
      )}

      {error && !data && (
        <div className="py-16 text-center space-y-4">
          <p className="text-sm text-zinc-300">{error}</p>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#1ED760] text-black text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {data && (
        <div className="space-y-10">
          {/* Direct Background-Ready Phonk (Creative Commons Audio) */}
          {data.royaltyFreeTracks.length > 0 && (
            <section aria-labelledby="phonk-cc-heading" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Headphones className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
                    <h2 id="phonk-cc-heading" className="font-display text-lg sm:text-xl font-bold text-white">
                      Background-Ready Free Phonk &amp; Bass
                    </h2>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Verified Creative Commons MP3 audio from Internet Archive · Optimized for continuous mobile background &amp; lock-screen playback.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => onPlayTrack(data.royaltyFreeTracks[0], data.royaltyFreeTracks)}
                    className="px-4 py-2 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#1ED760]" aria-hidden="true" />
                    <span>Play Free Mix</span>
                  </button>
                  <DownloadAllButton tracks={data.royaltyFreeTracks} />
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-1">
                {data.royaltyFreeTracks.map((track, idx) => (
                  <TrackRow
                    key={`${track.id}-${idx}`}
                    track={track}
                    index={idx}
                    isCurrent={currentTrack?.id === track.id}
                    isPlaying={isPlaying}
                    isLiked={likedIds.has(track.id)}
                    userPlaylists={userPlaylists}
                    onPlay={(t) => onPlayTrack(t, data.royaltyFreeTracks)}
                    onToggleLike={onToggleLike}
                    onAddToQueue={onAddToQueue}
                    onAddToPlaylist={onAddToPlaylist}
                    onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                    onNavigate={onNavigate}
                    showAlbum={false}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Live Phonk Catalog Tracks */}
          {data.tracks.length > 0 && (
            <section aria-labelledby="phonk-live-heading" className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 id="phonk-live-heading" className="font-display text-lg sm:text-xl font-bold text-white">
                    {activeMeta.name} Tracks
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Live discovery tracks · Auto-queues continuous radio
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onPlayTrack(data.tracks[0], data.tracks)}
                  className="px-4 py-1.5 rounded-full bg-[#1ED760] hover:bg-[#1FDF64] text-black text-xs font-bold cursor-pointer"
                >
                  Play All
                </button>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-1">
                {data.tracks.map((track, idx) => (
                  <TrackRow
                    key={`${track.id}-${idx}`}
                    track={track}
                    index={idx}
                    isCurrent={currentTrack?.id === track.id}
                    isPlaying={isPlaying}
                    isLiked={likedIds.has(track.id)}
                    userPlaylists={userPlaylists}
                    onPlay={(t) => onPlayTrack(t, data.tracks)}
                    onToggleLike={onToggleLike}
                    onAddToQueue={onAddToQueue}
                    onAddToPlaylist={onAddToPlaylist}
                    onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                    onNavigate={onNavigate}
                    showAlbum={false}
                  />
                ))}
              </div>

              {data.nextToken && (
                <div>
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={handleLoadMore}
                    className="h-10 px-5 rounded-lg bg-[#141418] border border-white/[0.1] hover:bg-[#1B1B22] text-xs font-medium text-zinc-200 inline-flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {loadingMore && <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />}
                    <span>{loadingMore ? 'Loading more phonk...' : 'Load More Phonk'}</span>
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Phonk Playlists */}
          {data.playlists.length > 0 && (
            <section aria-labelledby="phonk-playlists-heading" className="space-y-4">
              <h2 id="phonk-playlists-heading" className="font-display text-lg sm:text-xl font-bold text-white">
                {activeMeta.name} Playlists
              </h2>
              <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 sm:gap-4 sm:overflow-visible">
                {data.playlists.slice(0, 10).map((card) => (
                  <div key={card.id} className="w-[154px] shrink-0 snap-start sm:w-auto">
                    <MediaCard item={card} onNavigate={onNavigate} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Phonk Albums */}
          {data.albums.length > 0 && (
            <section aria-labelledby="phonk-albums-heading" className="space-y-4">
              <h2 id="phonk-albums-heading" className="font-display text-lg sm:text-xl font-bold text-white">
                {activeMeta.name} Albums &amp; EPs
              </h2>
              <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 sm:gap-4 sm:overflow-visible">
                {data.albums.slice(0, 10).map((card) => (
                  <div key={card.id} className="w-[154px] shrink-0 snap-start sm:w-auto">
                    <MediaCard item={card} onNavigate={onNavigate} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
