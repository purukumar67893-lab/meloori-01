import { ArrowRight, Flame, RefreshCw } from 'lucide-react';
import type { ExploreResponse, MoodCategory, TrackItem, UserPlaylist, ViewRoute } from '../types/music';
import { MediaCard } from '../components/MediaCard';
import { TrackRow } from '../components/TrackRow';

interface ExploreViewProps {
  data: ExploreResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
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
  onSelectMood: (mood: MoodCategory) => void;
}

export function ExploreView({
  data,
  loading,
  error,
  onRetry,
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
  onSelectMood,
}: ExploreViewProps) {
  if (loading && !data) {
    return (
      <div className="space-y-8 animate-pulse">
        <div className="h-8 w-48 bg-[#141418] rounded" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="aspect-[3/4] rounded-xl bg-[#141418]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="py-20 text-center space-y-4">
        <h1 className="font-display text-xl font-semibold text-zinc-200">Unable to load Explore</h1>
        <p className="text-sm text-zinc-400">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D81B43] hover:bg-[#BE123C] text-white text-sm font-medium"
        >
          <RefreshCw aria-hidden="true" className="w-4 h-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const newReleases = data?.newReleases || [];
  const moods = data?.moods || [];
  const trending = data?.trending || [];

  return (
    <div className="space-y-10 pb-8">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-white">Explore</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Every Mood Has a Melody · New albums, singles, moods, and trending tracks from Meloori.
        </p>
      </div>

      {/* Dedicated Phonk Hub Shortcut */}
      <div className="rounded-2xl bg-gradient-to-r from-[#2D0D1A] via-[#1B121B] to-[#131318] border border-white/[0.08] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FF4D6D]/20 border border-[#FF4D6D]/30 flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5 text-[#FF4D6D]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-white truncate">Dedicated Phonk Music Hub</div>
            <p className="text-xs text-zinc-300 truncate">
              10 Phonk subgenres: Brazilian, Drift, Aggressive, Memphis, Dark, Atmospheric, Workout, Night Drive, Slowed &amp; Viral
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ view: 'phonk' })}
          className="h-9 px-4 rounded-full bg-[#1ED760] hover:bg-[#1FDF64] text-black text-xs font-bold whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors cursor-pointer"
        >
          Explore Phonk
        </button>
      </div>

      {/* New Releases */}
      {newReleases.length > 0 && (
        <section aria-labelledby="explore-new-releases" className="space-y-4">
          <h2 id="explore-new-releases" className="font-display text-xl font-semibold text-white">
            New Albums &amp; Singles
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {newReleases.slice(0, 15).map((item, idx) => (
              <MediaCard
                key={item.id}
                item={item}
                onNavigate={onNavigate}
                onPlayTrack={(t) => onPlayTrack(t)}
                priority={idx < 4}
              />
            ))}
          </div>
        </section>
      )}

      {/* Moods & Genres Quick Directory */}
      {moods.length > 0 && (
        <section aria-labelledby="explore-moods-genres" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 id="explore-moods-genres" className="font-display text-xl font-semibold text-white">
              Moods &amp; Genres
            </h2>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'moods' })}
              className="text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1"
            >
              <span>Browse all</span>
              <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {moods.slice(0, 18).map((mood) => (
              <button
                key={`${mood.title}-${mood.params}`}
                type="button"
                onClick={() => onSelectMood(mood)}
                className="px-4 py-3 rounded-xl bg-[#141418] border border-white/[0.08] hover:bg-[#1C1C23] hover:border-[#FF2D55]/50 text-left text-sm font-medium text-zinc-200 transition-colors truncate"
              >
                {mood.title}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Trending Songs */}
      {trending.length > 0 && (
        <section aria-labelledby="explore-trending" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 id="explore-trending" className="font-display text-xl font-semibold text-white">
              Trending Tracks
            </h2>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'charts' })}
              className="text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1"
            >
              <span>Full charts</span>
              <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            {trending.slice(0, 10).map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                isCurrent={currentTrack?.id === track.id}
                isPlaying={isPlaying}
                isLiked={likedIds.has(track.id)}
                userPlaylists={userPlaylists}
                onPlay={(t) => onPlayTrack(t, trending)}
                onToggleLike={onToggleLike}
                onAddToQueue={onAddToQueue}
                onAddToPlaylist={onAddToPlaylist}
                onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
