import { useEffect, useMemo, useState } from 'react';
import { Flame, Loader2, Play, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import { ytMusicApi } from '../lib/api';
import type {
  GenreFeedResponse,
  HomeFeedResponse,
  MediaCardItem,
  TrackItem,
  UserPlaylist,
  ViewRoute,
} from '../types/music';
import { Artwork } from '../components/Artwork';
import { MediaCard } from '../components/MediaCard';
import { TrackRow } from '../components/TrackRow';

type HomeCategoryTab = 'all' | 'music' | 'podcasts' | 'audiobooks';

interface HomeViewProps {
  data: HomeFeedResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  currentTrack: TrackItem | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  recentTracks: TrackItem[];
  userPlaylists: UserPlaylist[];
  onPlayTrack: (track: TrackItem, queue?: TrackItem[]) => void;
  onToggleLike: (track: TrackItem) => void;
  onAddToQueue: (track: TrackItem) => void;
  onAddToPlaylist: (playlistId: string, track: TrackItem) => void;
  onCreatePlaylistWithTrack: (track: TrackItem) => void;
  onNavigate: (route: ViewRoute) => void;
}

const CATEGORY_TABS: Array<{ id: HomeCategoryTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'music', label: 'Music' },
  { id: 'podcasts', label: 'Podcasts' },
  { id: 'audiobooks', label: 'Audiobooks' },
];

const GENRE_TABS: Array<{ slug: string; label: string }> = [
  { slug: 'for-you', label: 'For You' },
  { slug: 'phonk', label: 'Phonk' },
  { slug: 'brazilian-phonk', label: 'Brazilian Phonk' },
  { slug: 'drift-phonk', label: 'Drift Phonk' },
  { slug: 'aggressive-phonk', label: 'Aggressive Phonk' },
  { slug: 'funk', label: 'Funk' },
  { slug: 'edm', label: 'EDM' },
  { slug: 'hip-hop', label: 'Hip-Hop' },
  { slug: 'rap', label: 'Rap' },
  { slug: 'pop', label: 'Pop' },
  { slug: 'bollywood', label: 'Bollywood' },
  { slug: 'lofi', label: 'Lo-Fi' },
  { slug: 'slowed-reverb', label: 'Slowed + Reverb' },
  { slug: 'instrumental', label: 'Instrumental' },
];

export function HomeView({
  data,
  loading,
  error,
  onRetry,
  currentTrack,
  isPlaying,
  likedIds,
  recentTracks,
  userPlaylists,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onNavigate,
}: HomeViewProps) {
  const [activeCategory, setActiveCategory] = useState<HomeCategoryTab>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('for-you');
  const [genreFeed, setGenreFeed] = useState<GenreFeedResponse | null>(null);
  const [genreLoading, setGenreLoading] = useState(false);
  const [categoryTracks, setCategoryTracks] = useState<TrackItem[]>([]);
  const [categoryCards, setCategoryCards] = useState<MediaCardItem[]>([]);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [adMuted, setAdMuted] = useState(true);
  const [spotlightLoading, setSpotlightLoading] = useState(false);

  useEffect(() => {
    if (activeCategory !== 'podcasts' && activeCategory !== 'audiobooks') {
      return;
    }
    let cancelled = false;
    setCategoryLoading(true);
    const cat = activeCategory === 'podcasts' ? 'podcast' : 'audiobook';
    ytMusicApi
      .getDownloadCatalog(cat)
      .then(async (res) => {
        if (cancelled) return;
        if (res.tracks.length > 0 || res.collections.length > 0) {
          setCategoryTracks(res.tracks);
          setCategoryCards(res.collections);
          return;
        }
        const query = activeCategory === 'podcasts' ? 'music podcast episode' : 'full audiobook';
        const fallback = await ytMusicApi.search(query, 'all');
        if (cancelled) return;
        setCategoryTracks(fallback.tracks || []);
        setCategoryCards([...(fallback.playlists || []), ...(fallback.albums || [])]);
      })
      .catch(() => {
        if (!cancelled) {
          setCategoryTracks([]);
          setCategoryCards([]);
        }
      })
      .finally(() => {
        if (!cancelled) setCategoryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCategory]);

  useEffect(() => {
    if (selectedGenre === 'for-you') {
      setGenreFeed(null);
      return;
    }

    let cancelled = false;
    setGenreLoading(true);
    ytMusicApi
      .getGenre(selectedGenre)
      .then((res) => {
        if (!cancelled) setGenreFeed(res);
      })
      .catch(() => {
        if (!cancelled) setGenreFeed(null);
      })
      .finally(() => {
        if (!cancelled) setGenreLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedGenre]);

  const sections = data?.sections || [];

  const allHomeTracks = useMemo(
    () => sections.flatMap((s) => s.tracks || []),
    [sections]
  );

  const allHomeCards = useMemo(
    () => sections.flatMap((s) => s.cards || []),
    [sections]
  );

  // Two-column Spotify-style quick-access tiles (8 items: mix of playlists, albums, and top picks)
  const quickGridItems = useMemo<Array<{ id: string; title: string; thumbnail: string; card?: MediaCardItem; track?: TrackItem }>>(() => {
    const items: Array<{ id: string; title: string; thumbnail: string; card?: MediaCardItem; track?: TrackItem }> = [];
    const seen = new Set<string>();

    for (const card of allHomeCards) {
      if (items.length >= 8) break;
      if (!card.id || seen.has(card.id)) continue;
      seen.add(card.id);
      items.push({
        id: card.id,
        title: card.title,
        thumbnail: card.thumbnail,
        card,
      });
    }

    for (const track of allHomeTracks) {
      if (items.length >= 8) break;
      if (!track.id || seen.has(track.id)) continue;
      seen.add(track.id);
      items.push({
        id: track.id,
        title: track.title,
        thumbnail: track.thumbnail,
        track,
      });
    }

    return items;
  }, [allHomeCards, allHomeTracks]);

  // "Jump back in" combines recent listening history with fresh albums/playlists
  const jumpBackInCards = useMemo<Array<{ id: string; title: string; subtitle: string; thumbnail: string; track?: TrackItem; card?: MediaCardItem }>>(() => {
    const out: Array<{ id: string; title: string; subtitle: string; thumbnail: string; track?: TrackItem; card?: MediaCardItem }> = [];
    const seen = new Set<string>();

    for (const track of recentTracks) {
      if (out.length >= 10) break;
      if (!track.id || seen.has(track.id)) continue;
      seen.add(track.id);
      out.push({
        id: track.id,
        title: track.title,
        subtitle: track.artists.map((a) => a.name).join(', ') || 'Recently played',
        thumbnail: track.thumbnail,
        track,
      });
    }

    for (const card of allHomeCards.slice(4)) {
      if (out.length >= 10) break;
      if (!card.id || seen.has(card.id)) continue;
      seen.add(card.id);
      out.push({
        id: card.id,
        title: card.title,
        subtitle: card.subtitle || 'Playlist',
        thumbnail: card.thumbnail,
        card,
      });
    }

    for (const track of allHomeTracks.slice(0, 10)) {
      if (out.length >= 10) break;
      if (!track.id || seen.has(track.id)) continue;
      seen.add(track.id);
      out.push({
        id: track.id,
        title: track.title,
        subtitle: track.artists.map((a) => a.name).join(', '),
        thumbnail: track.thumbnail,
        track,
      });
    }

    return out;
  }, [recentTracks, allHomeCards, allHomeTracks]);

  // "Albums featuring songs you like" (Spotify-style album shelf derived from liked/recent albums + catalog albums)
  const albumsFromLikesCards = useMemo<MediaCardItem[]>(() => {
    const albums: MediaCardItem[] = [];
    const seen = new Set<string>();

    const likedTracksList = allHomeTracks.filter((t) => likedIds.has(t.id));
    for (const track of [...likedTracksList, ...recentTracks, ...allHomeTracks]) {
      if (albums.length >= 10) break;
      const albId = track.album?.id;
      const albName = track.album?.name;
      if (!albId || !albName || seen.has(albId)) continue;
      seen.add(albId);
      albums.push({
        id: albId,
        title: albName,
        subtitle: track.artists.map((a) => a.name).join(', ') || 'Album',
        thumbnail: track.thumbnail,
        itemType: 'album',
        artists: track.artists,
      });
    }

    for (const card of allHomeCards) {
      if (albums.length >= 10) break;
      if (card.itemType !== 'album' || !card.id || seen.has(card.id)) continue;
      seen.add(card.id);
      albums.push(card);
    }

    for (const card of allHomeCards) {
      if (albums.length >= 10) break;
      if (!card.id || seen.has(card.id)) continue;
      seen.add(card.id);
      albums.push(card);
    }

    return albums;
  }, [allHomeTracks, likedIds, recentTracks, allHomeCards]);

  const handleLoadMoreGenre = async () => {
    if (!genreFeed?.nextToken || loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await ytMusicApi.searchMore(genreFeed.nextToken, 'song');
      setGenreFeed((prev) => {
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

  const spotlightTrack = allHomeTracks[0] || null;
  const spotlightCard = allHomeCards[0] || null;

  const handlePlaySpotlight = async () => {
    if (spotlightTrack) {
      onPlayTrack(spotlightTrack, allHomeTracks.slice(0, 20));
      return;
    }
    setSpotlightLoading(true);
    try {
      const res = await ytMusicApi.getGenre('pop');
      if (res.tracks.length > 0) {
        onPlayTrack(res.tracks[0], res.tracks);
      }
    } finally {
      setSpotlightLoading(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse pb-8">
        <div className="flex items-center gap-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-9 w-20 rounded-full bg-[#1C1C22]" />
          ))}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-14 rounded-lg bg-[#1C1C22]" />
          ))}
        </div>
        <div className="h-56 rounded-2xl bg-[#16161B]" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="aspect-square rounded-xl bg-[#1C1C22]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="py-20 text-center space-y-4">
        <h1 className="font-display text-xl font-semibold text-zinc-200">Unable to reach Meloori</h1>
        <p className="text-sm text-zinc-400">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#1ED760] text-black text-sm font-semibold hover:bg-[#1FDF64] cursor-pointer"
        >
          <RefreshCw aria-hidden="true" className="w-4 h-4" />
          <span>Retry Connection</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-7 pb-8">
      <h1 className="sr-only">Meloori - Every Mood Has a Melody</h1>

      {/* Top Row: Category Tabs (All, Music, Podcasts, Audiobooks) */}
      <div
        role="region"
        aria-label="Browse content categories"
        className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar min-w-0"
      >
        {CATEGORY_TABS.map((tab) => {
          const active = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setActiveCategory(tab.id);
                if (tab.id === 'all' || tab.id === 'music') {
                  setSelectedGenre('for-you');
                }
              }}
              className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#1ED760] text-black'
                  : 'bg-[#232327] text-white hover:bg-[#2F2F35]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* PODCASTS & AUDIOBOOKS TABS (Live Catalog Results) */}
      {(activeCategory === 'podcasts' || activeCategory === 'audiobooks') && (
        <section aria-labelledby="category-live-heading" className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 id="category-live-heading" className="font-display text-xl sm:text-2xl font-bold text-white">
                {activeCategory === 'podcasts' ? 'Music Podcasts & Shows' : 'Audiobooks & Spoken Word'}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                {activeCategory === 'podcasts'
                  ? 'Live music podcasts, artist interviews, and radio episodes.'
                  : 'Listen to real audiobooks, stories, and narrated sessions.'}
              </p>
            </div>
            {categoryTracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(categoryTracks[0], categoryTracks)}
                className="h-10 px-4 rounded-lg bg-[#1ED760] hover:bg-[#1FDF64] text-black text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Play All
              </button>
            )}
          </div>

          {categoryLoading ? (
            <div className="space-y-3 animate-pulse">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-14 rounded-lg bg-[#18181C]" />
              ))}
            </div>
          ) : categoryTracks.length === 0 && categoryCards.length === 0 ? (
            <div className="py-12 text-center rounded-2xl bg-[#141418] border border-white/[0.06] space-y-3">
              <p className="text-sm text-zinc-300">
                No {activeCategory} loaded right now. Try searching directly or explore music tracks.
              </p>
              <button
                type="button"
                onClick={() =>
                  onNavigate({
                    view: 'search',
                    query: activeCategory === 'podcasts' ? 'podcast' : 'audiobook',
                    filter: 'all',
                  })
                }
                className="px-4 py-2 rounded-full bg-[#1ED760] text-black text-xs font-bold cursor-pointer"
              >
                Search {activeCategory === 'podcasts' ? 'Podcasts' : 'Audiobooks'}
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              {categoryTracks.length > 0 && (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-1">
                  {categoryTracks.slice(0, 12).map((track, idx) => (
                    <TrackRow
                      key={`${track.id}-${idx}`}
                      track={track}
                      index={idx}
                      isCurrent={currentTrack?.id === track.id}
                      isPlaying={isPlaying}
                      isLiked={likedIds.has(track.id)}
                      userPlaylists={userPlaylists}
                      onPlay={(t) => onPlayTrack(t, categoryTracks)}
                      onToggleLike={onToggleLike}
                      onAddToQueue={onAddToQueue}
                      onAddToPlaylist={onAddToPlaylist}
                      onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                      onNavigate={onNavigate}
                      showAlbum={false}
                    />
                  ))}
                </div>
              )}

              {categoryCards.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {categoryCards.slice(0, 10).map((card) => (
                    <MediaCard
                      key={card.id}
                      item={card}
                      onNavigate={onNavigate}
                      onPlayTrack={(t) => onPlayTrack(t)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ALL & MUSIC TABS */}
      {(activeCategory === 'all' || activeCategory === 'music') && (
        <>
          {/* Two-Column Quick Playlist & Album Grid (Spotify-Style Tiles) */}
          {quickGridItems.length > 0 && selectedGenre === 'for-you' && (
            <section aria-label="Quick picks and playlists">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
                {quickGridItems.map((item) => {
                  const isCurrent = item.track && currentTrack?.id === item.track.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.card) {
                          if (item.card.itemType === 'album') {
                            onNavigate({ view: 'album', id: item.card.id });
                          } else if (item.card.itemType === 'playlist') {
                            onNavigate({ view: 'playlist', id: item.card.id });
                          } else if (item.card.itemType === 'artist') {
                            onNavigate({ view: 'artist', id: item.card.id });
                          } else {
                            onPlayTrack({
                              id: item.card.id,
                              title: item.card.title,
                              artists: item.card.artists || [{ name: item.card.subtitle }],
                              thumbnail: item.card.thumbnail,
                              itemType: 'song',
                            });
                          }
                        } else if (item.track) {
                          onPlayTrack(item.track, allHomeTracks);
                        }
                      }}
                      className={`group flex items-center gap-2.5 rounded-lg overflow-hidden text-left transition-colors min-h-[56px] cursor-pointer ${
                        isCurrent
                          ? 'bg-[#2C2C34] ring-1 ring-[#1ED760]/60'
                          : 'bg-[#212126] hover:bg-[#2C2C33]'
                      }`}
                    >
                      <Artwork
                        src={item.thumbnail}
                        alt={item.title}
                        className="w-14 h-14 shrink-0"
                        rounded="sm"
                        width={56}
                        height={56}
                        sizes="56px"
                      />
                      <span className="text-xs sm:text-[13px] font-semibold text-white line-clamp-2 pr-2.5 leading-tight flex-1">
                        {item.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Featured Live Spotlight Section */}
          {activeCategory === 'all' && selectedGenre === 'for-you' && (spotlightTrack || spotlightCard) && (
            <section aria-label="Featured spotlight">
              <div className="rounded-2xl bg-[#16161B] border border-white/[0.08] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-xs font-medium text-zinc-300">Featured Today</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAdMuted((m) => !m)}
                      aria-label={adMuted ? 'Unmute featured preview' : 'Mute featured preview'}
                      className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                    >
                      {adMuted ? (
                        <VolumeX className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="relative h-44 sm:h-52 w-full overflow-hidden bg-black">
                  <Artwork
                    src={spotlightTrack?.thumbnail || spotlightCard?.thumbnail || ''}
                    alt={spotlightTrack?.title || spotlightCard?.title || 'Featured music'}
                    className="w-full h-full"
                    rounded="sm"
                    width={640}
                    height={320}
                    priority
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#16161B] via-black/35 to-transparent"
                  />
                </div>

                <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-semibold text-white truncate">
                      {spotlightTrack?.title || spotlightCard?.title}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
                      {spotlightTrack
                        ? spotlightTrack.artists.map((a) => a.name).join(', ')
                        : spotlightCard?.subtitle || 'Trending right now on Meloori'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={spotlightLoading}
                    onClick={() => void handlePlaySpotlight()}
                    className="px-5 py-2.5 rounded-full bg-white text-black hover:bg-zinc-200 active:scale-[0.98] text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {spotlightLoading ? 'Starting...' : 'Listen now'}
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Albums featuring songs you like (Spotify-style smooth horizontal shelf) */}
          {albumsFromLikesCards.length > 0 && selectedGenre === 'for-you' && (
            <section aria-labelledby="section-albums-you-like" className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 id="section-albums-you-like" className="font-display text-lg sm:text-2xl font-bold text-white">
                  Albums featuring songs you like
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'albums' })}
                  className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer shrink-0"
                >
                  Show all
                </button>
              </div>

              <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 sm:gap-4 sm:overflow-visible">
                {albumsFromLikesCards.slice(0, 10).map((card, cardIdx) => (
                  <div key={card.id} className="w-[154px] shrink-0 snap-start sm:w-auto">
                    <MediaCard
                      item={card}
                      onNavigate={onNavigate}
                      onPlayTrack={(t) => onPlayTrack(t)}
                      priority={cardIdx < 2}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Jump Back In Section (Smooth Horizontal Scroll on Mobile) */}
          {jumpBackInCards.length > 0 && selectedGenre === 'for-you' && (
            <section aria-labelledby="section-jump-back-in" className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 id="section-jump-back-in" className="font-display text-lg sm:text-2xl font-bold text-white">
                  Jump back in
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'explore' })}
                  className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer shrink-0"
                >
                  Show all
                </button>
              </div>

              <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 sm:gap-4 sm:overflow-visible">
                {jumpBackInCards.slice(0, 10).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      if (entry.track) {
                        onPlayTrack(entry.track, recentTracks.length > 0 ? recentTracks : allHomeTracks);
                      } else if (entry.card) {
                        if (entry.card.itemType === 'album') {
                          onNavigate({ view: 'album', id: entry.card.id });
                        } else if (entry.card.itemType === 'playlist') {
                          onNavigate({ view: 'playlist', id: entry.card.id });
                        } else if (entry.card.itemType === 'artist') {
                          onNavigate({ view: 'artist', id: entry.card.id });
                        }
                      }
                    }}
                    className="group w-[154px] shrink-0 snap-start sm:w-auto text-left space-y-2.5 rounded-xl p-2 -m-2 hover:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-[#18181D]">
                      <Artwork
                        src={entry.thumbnail}
                        alt={entry.title}
                        className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                        rounded="lg"
                        width={240}
                        height={240}
                        sizes="(max-width: 640px) 154px, 220px"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute right-2 bottom-2 w-10 h-10 rounded-full bg-[#1ED760] text-black flex items-center justify-center shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all"
                      >
                        <Play className="w-4 h-4 fill-black ml-0.5" />
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{entry.title}</div>
                      <div className="text-xs text-zinc-400 truncate mt-0.5">{entry.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Dedicated Phonk Hub Banner CTA */}
          {selectedGenre === 'for-you' && (
            <section aria-label="Phonk Music Station shortcut">
              <div className="rounded-2xl bg-gradient-to-r from-[#2D0D1A] via-[#1B121B] to-[#131318] border border-white/[0.08] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#FF4D6D]/20 border border-[#FF4D6D]/30 flex items-center justify-center shrink-0">
                    <Flame className="w-5 h-5 text-[#FF4D6D]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold text-white truncate">
                      Phonk &amp; Drift Station — 10 Subgenres
                    </div>
                    <p className="text-xs text-zinc-300 truncate">
                      Brazilian Phonk, Drift Phonk, Aggressive, Memphis, Dark, Slowed &amp; background-ready mixes
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'phonk' })}
                  className="h-9 px-4 rounded-full bg-[#1ED760] hover:bg-[#1FDF64] text-black text-xs font-bold whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors cursor-pointer"
                >
                  Open Phonk Hub
                </button>
              </div>
            </section>
          )}

          {/* Genre Filter Row (visible in Music tab or below Jump back in) */}
          <div
            role="region"
            aria-label="Filter music by genre"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0"
          >
            {GENRE_TABS.map((tab) => {
              const active = selectedGenre === tab.slug;
              return (
                <button
                  key={tab.slug}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedGenre(tab.slug)}
                  className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border cursor-pointer ${
                    active
                      ? 'bg-[#1ED760] text-black border-[#1ED760]'
                      : 'bg-[#1C1C22] text-zinc-200 border-white/[0.08] hover:text-white hover:bg-[#272730]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Genre Feed OR Full Meloori Live Sections */}
          {selectedGenre !== 'for-you' ? (
            genreLoading ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-7 w-48 bg-[#141418] rounded" />
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="h-14 rounded-lg bg-[#141418]" />
                  ))}
                </div>
              </div>
            ) : genreFeed ? (
              <div className="space-y-10">
                {genreFeed.tracks.length > 0 && (
                  <section aria-labelledby="section-genre-tracks" className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <h2 id="section-genre-tracks" className="font-display text-xl font-semibold text-white">
                          {genreFeed.title} Tracks
                        </h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Live songs from Meloori · Auto-queues endless radio
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onPlayTrack(genreFeed.tracks[0], genreFeed.tracks)}
                        className="px-4 py-2 rounded-full text-xs font-semibold text-black bg-[#1ED760] hover:bg-[#1FDF64] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Play All
                      </button>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-1">
                      {genreFeed.tracks.map((track, idx) => (
                        <TrackRow
                          key={`${track.id}-${idx}`}
                          track={track}
                          index={idx}
                          isCurrent={currentTrack?.id === track.id}
                          isPlaying={isPlaying}
                          isLiked={likedIds.has(track.id)}
                          userPlaylists={userPlaylists}
                          onPlay={(t) => onPlayTrack(t, genreFeed.tracks)}
                          onToggleLike={onToggleLike}
                          onAddToQueue={onAddToQueue}
                          onAddToPlaylist={onAddToPlaylist}
                          onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                          onNavigate={onNavigate}
                          showAlbum={false}
                        />
                      ))}
                    </div>

                    {genreFeed.nextToken && (
                      <div className="pt-2">
                        <button
                          type="button"
                          disabled={loadingMore}
                          onClick={handleLoadMoreGenre}
                          className="h-10 px-5 rounded-lg bg-[#141418] border border-white/[0.1] hover:bg-[#1B1B22] text-xs font-medium text-zinc-200 inline-flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {loadingMore && <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />}
                          <span>{loadingMore ? 'Loading more songs...' : 'Load More Songs'}</span>
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {genreFeed.playlists.length > 0 && (
                  <section aria-labelledby="section-genre-playlists" className="space-y-4">
                    <h2 id="section-genre-playlists" className="font-display text-xl font-semibold text-white">
                      {genreFeed.title} Playlists
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {genreFeed.playlists.slice(0, 10).map((card) => (
                        <MediaCard key={card.id} item={card} onNavigate={onNavigate} />
                      ))}
                    </div>
                  </section>
                )}

                {genreFeed.albums.length > 0 && (
                  <section aria-labelledby="section-genre-albums" className="space-y-4">
                    <h2 id="section-genre-albums" className="font-display text-xl font-semibold text-white">
                      {genreFeed.title} Albums
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {genreFeed.albums.slice(0, 10).map((card) => (
                        <MediaCard key={card.id} item={card} onNavigate={onNavigate} />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            ) : null
          ) : (
            sections.map((section, idx) => {
              if (section.kind === 'tracks' && section.tracks && section.tracks.length > 0) {
                const displayTracks = section.tracks.slice(0, 14);
                const headingId = `section-home-${idx}`;
                return (
                  <section key={`${section.title}-${idx}`} aria-labelledby={headingId} className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <h2 id={headingId} className="font-display text-xl font-semibold text-white">
                          {section.title}
                        </h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Live from Meloori · Every Mood Has a Melody
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onPlayTrack(displayTracks[0], displayTracks)}
                        className="px-4 py-1.5 rounded-full text-xs font-semibold text-black bg-[#1ED760] hover:bg-[#1FDF64] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Play All
                      </button>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-1">
                      {displayTracks.map((track, trackIdx) => (
                        <TrackRow
                          key={track.id}
                          track={track}
                          isCurrent={currentTrack?.id === track.id}
                          isPlaying={isPlaying}
                          isLiked={likedIds.has(track.id)}
                          userPlaylists={userPlaylists}
                          onPlay={(t) => onPlayTrack(t, section.tracks)}
                          onToggleLike={onToggleLike}
                          onAddToQueue={onAddToQueue}
                          onAddToPlaylist={onAddToPlaylist}
                          onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                          onNavigate={onNavigate}
                          showAlbum={false}
                          priority={idx === 0 && trackIdx < 4}
                        />
                      ))}
                    </div>
                  </section>
                );
              }

              if (section.kind === 'cards' && section.cards && section.cards.length > 0) {
                const headingId = `section-home-${idx}`;
                return (
                  <section key={`${section.title}-${idx}`} aria-labelledby={headingId} className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 id={headingId} className="font-display text-lg sm:text-xl font-bold text-white">
                        {section.title}
                      </h2>
                    </div>

                    <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 sm:gap-4 sm:overflow-visible">
                      {section.cards.slice(0, 10).map((card, cardIdx) => (
                        <div key={card.id} className="w-[154px] shrink-0 snap-start sm:w-auto">
                          <MediaCard
                            item={card}
                            onNavigate={onNavigate}
                            onPlayTrack={(t) => onPlayTrack(t)}
                            priority={idx <= 1 && cardIdx < 3}
                          />
                        </div>
                      ))}
                    </div>
                  </section>
                );
              }

              return null;
            })
          )}
        </>
      )}
    </div>
  );
}
