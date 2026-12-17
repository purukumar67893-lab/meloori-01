import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { ytMusicApi, getLocalDateKey } from './lib/api';
import { DownloadProvider } from './lib/downloadContext';
import { playbackClock } from './lib/playbackClock';
import {
  applyClientSeo,
  buildCollectionPageGraph,
  buildHomeGraph,
  mediaCardToSchemaItem,
  SITE_URL,
} from './lib/seo';
import { registerSonoraWebMcpTools } from './lib/webmcp';
import { libraryStorage } from './lib/storage';
import type {
  DownloadCategory,
  ExploreResponse,
  HomeFeedResponse,
  LyricsResponse,
  MoodCategory,
  SearchFilterType,
  TrackItem,
  UserPlaylist,
  ViewRoute,
} from './types/music';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PlayerBar } from './components/PlayerBar';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { YouTubeAudioEngine, type AudioEngineHandle } from './components/YouTubeAudioEngine';
import { HomeView } from './views/HomeView';

const CreatePlaylistModal = lazy(() =>
  import('./components/CreatePlaylistModal').then((m) => ({ default: m.CreatePlaylistModal }))
);
const NowPlayingView = lazy(() =>
  import('./components/NowPlayingView').then((m) => ({ default: m.NowPlayingView }))
);
const QueuePanel = lazy(() =>
  import('./components/QueuePanel').then((m) => ({ default: m.QueuePanel }))
);
const ArtistsView = lazy(() =>
  import('./views/ArtistsView').then((m) => ({ default: m.ArtistsView }))
);
const ChartsView = lazy(() =>
  import('./views/ChartsView').then((m) => ({ default: m.ChartsView }))
);
const DetailView = lazy(() =>
  import('./views/DetailView').then((m) => ({ default: m.DetailView }))
);
const ExploreView = lazy(() =>
  import('./views/ExploreView').then((m) => ({ default: m.ExploreView }))
);
const LibraryView = lazy(() =>
  import('./views/LibraryView').then((m) => ({ default: m.LibraryView }))
);
const MoodsView = lazy(() =>
  import('./views/MoodsView').then((m) => ({ default: m.MoodsView }))
);
const SearchView = lazy(() =>
  import('./views/SearchView').then((m) => ({ default: m.SearchView }))
);
const SongView = lazy(() =>
  import('./views/SongView').then((m) => ({ default: m.SongView }))
);
const PhonkView = lazy(() =>
  import('./views/PhonkView').then((m) => ({ default: m.PhonkView }))
);
const DownloadsView = lazy(() =>
  import('./views/DownloadsView').then((m) => ({ default: m.DownloadsView }))
);

function ViewFallback() {
  return (
    <div className="space-y-6 animate-pulse py-2" aria-busy="true" aria-label="Loading view">
      <div className="h-8 w-48 rounded bg-[#141418]" />
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="aspect-[3/4] rounded-xl bg-[#141418]" />
        ))}
      </div>
    </div>
  );
}

function routeFromLocation(pathname: string, search: string): ViewRoute {
  const params = new URLSearchParams(search);
  const query = (params.get('q') || '').trim();
  if (query) {
    return { view: 'search', query, filter: 'all' };
  }
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean.startsWith('/song/')) {
    const id = decodeURIComponent(clean.slice('/song/'.length));
    if (id) return { view: 'song', id };
  }
  if (clean.startsWith('/album/')) {
    const id = decodeURIComponent(clean.slice('/album/'.length));
    if (id) return { view: 'album', id };
  }
  if (clean.startsWith('/artist/')) {
    const id = decodeURIComponent(clean.slice('/artist/'.length));
    if (id) return { view: 'artist', id };
  }
  if (clean.startsWith('/playlist/')) {
    const id = decodeURIComponent(clean.slice('/playlist/'.length));
    if (id) return { view: 'playlist', id };
  }

  switch (clean) {
    case '/explore':
      return { view: 'explore' };
    case '/charts':
      return { view: 'charts' };
    case '/songs':
      return { view: 'songs' };
    case '/albums':
      return { view: 'albums' };
    case '/artists':
      return { view: 'artists' };
    case '/playlists':
      return { view: 'playlists' };
    case '/moods':
      return { view: 'moods' };
    case '/phonk': {
      const subgenre = (params.get('subgenre') || '').trim() || undefined;
      return { view: 'phonk', subgenre };
    }
    case '/library':
      return { view: 'library' };
    case '/downloads': {
      const rawCat = (params.get('category') || '').trim().toLowerCase();
      const cat: DownloadCategory | undefined =
        rawCat === 'song' || rawCat === 'phonk' || rawCat === 'podcast' || rawCat === 'audiobook'
          ? rawCat
          : undefined;
      return { view: 'downloads', category: cat };
    }
    case '/search':
      return { view: 'search', query: '', filter: 'all' };
    default:
      return { view: 'home' };
  }
}

function pathnameFromRoute(next: ViewRoute): string | null {
  switch (next.view) {
    case 'home':
      return '/';
    case 'explore':
      return '/explore';
    case 'charts':
      return '/charts';
    case 'songs':
      return '/songs';
    case 'albums':
      return '/albums';
    case 'artists':
      return '/artists';
    case 'playlists':
      return next.selectedMood ? null : '/playlists';
    case 'moods':
      return next.selectedMood ? null : '/moods';
    case 'phonk':
      return next.subgenre ? `/phonk?subgenre=${encodeURIComponent(next.subgenre)}` : '/phonk';
    case 'library':
      return !next.tab && !next.playlistId ? '/library' : null;
    case 'downloads':
      return next.category && next.category !== 'all'
        ? `/downloads?category=${encodeURIComponent(next.category)}`
        : '/downloads';
    case 'search':
      return !next.query ? '/search' : null;
    case 'song':
      return `/song/${encodeURIComponent(next.id)}`;
    case 'album':
      return `/album/${encodeURIComponent(next.id)}`;
    case 'artist':
      return `/artist/${encodeURIComponent(next.id)}`;
    case 'playlist':
      return `/playlist/${encodeURIComponent(next.id)}`;
    default:
      return null;
  }
}

export default function App() {
  // Navigation history stack initialized from current URL path
  const [history, setHistory] = useState<ViewRoute[]>(() => [
    routeFromLocation(
      typeof window !== 'undefined' ? window.location.pathname : '/',
      typeof window !== 'undefined' ? window.location.search : ''
    ),
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const route = history[historyIndex];

  const navigate = useCallback(
    (next: ViewRoute) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        return [...sliced, next];
      });
      setHistoryIndex((i) => i + 1);
      const nextPath = pathnameFromRoute(next);
      if (nextPath && typeof window !== 'undefined' && (window.location.pathname !== nextPath || window.location.search)) {
        window.history.pushState(null, '', nextPath);
      }
    },
    [historyIndex]
  );

  useEffect(() => {
    const onPopState = () => {
      const next = routeFromLocation(window.location.pathname, window.location.search);
      setHistory([next]);
      setHistoryIndex(0);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const goBack = useCallback(() => {
    if (historyIndex <= 0) return;
    const prevIdx = historyIndex - 1;
    setHistoryIndex(prevIdx);
    const prevRoute = history[prevIdx];
    const prevPath = prevRoute ? pathnameFromRoute(prevRoute) : null;
    if (prevPath && typeof window !== 'undefined') {
      window.history.replaceState(null, '', prevPath);
    }
  }, [history, historyIndex]);

  // API Data
  const [homeData, setHomeData] = useState<HomeFeedResponse | null>(null);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeError, setHomeError] = useState<string | null>(null);

  const [exploreData, setExploreData] = useState<ExploreResponse | null>(null);
  const [exploreLoading, setExploreLoading] = useState(false);
  const [exploreError, setExploreError] = useState<string | null>(null);
  const exploreStartedRef = useRef(false);
  const hasHomeDataRef = useRef(false);
  const hasExploreDataRef = useRef(false);
  const lastHomeMetaRef = useRef<{ dateKey: string; fetchedAt: number } | null>(null);
  const lastExploreMetaRef = useRef<{ dateKey: string; fetchedAt: number } | null>(null);

  const loadHome = useCallback((force = false) => {
    const dateKey = getLocalDateKey();
    if (!hasHomeDataRef.current) {
      setHomeLoading(true);
    }
    setHomeError(null);
    ytMusicApi
      .getHome(dateKey, force)
      .then((res) => {
        hasHomeDataRef.current = true;
        lastHomeMetaRef.current = { dateKey: res.updatedDate || dateKey, fetchedAt: Date.now() };
        setHomeData(res);
      })
      .catch((err) => setHomeError(err instanceof Error ? err.message : 'Failed to load Home'))
      .finally(() => setHomeLoading(false));
  }, []);

  const loadExplore = useCallback((force = false) => {
    exploreStartedRef.current = true;
    const dateKey = getLocalDateKey();
    if (!hasExploreDataRef.current) {
      setExploreLoading(true);
    }
    setExploreError(null);
    ytMusicApi
      .getExplore(dateKey, force)
      .then((res) => {
        hasExploreDataRef.current = true;
        lastExploreMetaRef.current = { dateKey: res.updatedDate || dateKey, fetchedAt: Date.now() };
        setExploreData(res);
      })
      .catch((err) => setExploreError(err instanceof Error ? err.message : 'Failed to load Explore'))
      .finally(() => setExploreLoading(false));
  }, []);

  const retryHome = useCallback(() => loadHome(true), [loadHome]);
  const retryExplore = useCallback(() => loadExplore(true), [loadExplore]);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  useEffect(() => {
    const FEED_STALE_MS = 15 * 60 * 1000;

    const refreshFeedsIfNeeded = (forceOnDayChange = true) => {
      const todayKey = getLocalDateKey();
      const now = Date.now();
      const homeMeta = lastHomeMetaRef.current;
      const homeDayChanged = !homeMeta || homeMeta.dateKey !== todayKey;
      const homeStale = !homeMeta || now - homeMeta.fetchedAt > FEED_STALE_MS;

      if (homeDayChanged || homeStale) {
        loadHome(forceOnDayChange && homeDayChanged);
      }

      if (exploreStartedRef.current) {
        const expMeta = lastExploreMetaRef.current;
        const expDayChanged = !expMeta || expMeta.dateKey !== todayKey;
        const expStale = !expMeta || now - expMeta.fetchedAt > FEED_STALE_MS;
        if (expDayChanged || expStale) {
          loadExplore(forceOnDayChange && expDayChanged);
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshFeedsIfNeeded(true);
      }
    };
    const handleFocus = () => {
      refreshFeedsIfNeeded(true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    let midnightTimer: number | undefined;
    const scheduleMidnightRefresh = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        2
      );
      const delayMs = Math.max(1000, nextMidnight.getTime() - now.getTime());
      midnightTimer = window.setTimeout(() => {
        refreshFeedsIfNeeded(true);
        scheduleMidnightRefresh();
      }, delayMs);
    };
    scheduleMidnightRefresh();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      if (midnightTimer !== undefined) {
        window.clearTimeout(midnightTimer);
      }
    };
  }, [loadHome, loadExplore]);

  useEffect(() => {
    const needsExploreNow =
      route.view === 'explore' ||
      route.view === 'albums' ||
      route.view === 'charts' ||
      route.view === 'songs' ||
      route.view === 'moods' ||
      route.view === 'playlists';

    if (needsExploreNow && !exploreStartedRef.current) {
      loadExplore();
      return;
    }

    if (!homeLoading && !exploreStartedRef.current) {
      const timer = window.setTimeout(() => {
        if (!exploreStartedRef.current) {
          loadExplore();
        }
      }, 1500);
      return () => window.clearTimeout(timer);
    }
  }, [route.view, homeLoading, loadExplore]);

  // Local Library & Playlists (persisted on-device)
  const [likedTracks, setLikedTracks] = useState<TrackItem[]>(() => libraryStorage.getLikedTracks());
  const [recentTracks, setRecentTracks] = useState<TrackItem[]>(() => libraryStorage.getRecentTracks());
  const [userPlaylists, setUserPlaylists] = useState<UserPlaylist[]>(() => libraryStorage.getPlaylists());

  useEffect(() => {
    libraryStorage.saveLikedTracks(likedTracks);
  }, [likedTracks]);

  useEffect(() => {
    libraryStorage.saveRecentTracks(recentTracks);
  }, [recentTracks]);

  useEffect(() => {
    libraryStorage.savePlaylists(userPlaylists);
  }, [userPlaylists]);

  const openLibrary = useCallback(() => {
    navigate({ view: 'library' });
  }, [navigate]);

  const likedIds = useMemo(() => new Set(likedTracks.map((t) => t.id)), [likedTracks]);

  const toggleLike = useCallback(
    (track: TrackItem) => {
      const alreadyLiked = likedIds.has(track.id);
      setLikedTracks((prev) =>
        alreadyLiked ? prev.filter((t) => t.id !== track.id) : [track, ...prev.filter((t) => t.id !== track.id)]
      );
    },
    [likedIds]
  );

  const recordRecent = useCallback((track: TrackItem) => {
    setRecentTracks((prev) => [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 50));
  }, []);

  // Playlist Modal & Mutations
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [playlistModalTrack, setPlaylistModalTrack] = useState<TrackItem | null>(null);

  const handleCreatePlaylist = useCallback(
    (name: string, description: string, coverUrl: string, initialTrack: TrackItem | null) => {
      const newPl: UserPlaylist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name,
        description,
        coverUrl,
        createdAt: new Date().toISOString(),
        tracks: initialTrack ? [initialTrack] : [],
      };
      setUserPlaylists((prev) => [newPl, ...prev]);
    },
    []
  );

  const handleAddToPlaylist = useCallback((playlistId: string, track: TrackItem) => {
    setUserPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        if (pl.tracks.some((t) => t.id === track.id)) return pl;
        return { ...pl, tracks: [track, ...pl.tracks] };
      })
    );
  }, []);

  const handleRemoveFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setUserPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId) } : pl
      )
    );
  }, []);

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      setUserPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
      navigate({ view: 'library', tab: 'playlists' });
    },
    [navigate]
  );

  // Player & Queue State (restored across refreshes in paused state)
  const initialPrefs = useMemo(() => libraryStorage.getPrefs(), []);
  const initialSession = useMemo(() => libraryStorage.getPlayerSession(), []);
  const initialStartSecondsRef = useRef<number>(initialSession?.currentTime || 0);
  const [queue, setQueue] = useState<TrackItem[]>(() => initialSession?.queue || []);
  const [queueIndex, setQueueIndex] = useState(() => initialSession ? initialSession.queueIndex : -1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [volume, setVolume] = useState(initialPrefs.volume);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(initialPrefs.shuffle);
  const [repeat, setRepeat] = useState<'off' | 'all' | 'one'>(initialPrefs.repeat);
  const [seekRequest, setSeekRequest] = useState<{ seconds: number; nonce: number } | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [showVideo, setShowVideo] = useState(false);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [queuePanelOpen, setQueuePanelOpen] = useState(false);
  const [activePanelTab, setActivePanelTab] = useState<'queue' | 'lyrics'>('queue');

  const [lyricsData, setLyricsData] = useState<LyricsResponse | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);

  // Sleep Timer State
  const [sleepEndAt, setSleepEndAt] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [sleepEndOfTrack, setSleepEndOfTrack] = useState(false);

  const audioEngineRef = useRef<AudioEngineHandle>(null);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const sleepEndOfTrackRef = useRef(sleepEndOfTrack);
  sleepEndOfTrackRef.current = sleepEndOfTrack;

  const currentTrack = queueIndex >= 0 && queueIndex < queue.length ? queue[queueIndex] : null;
  const sessionInitializedClockRef = useRef(false);
  const lastSessionSavedAtRef = useRef(0);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const queueIndexRef = useRef(queueIndex);
  queueIndexRef.current = queueIndex;

  useEffect(() => {
    if (sessionInitializedClockRef.current) return;
    sessionInitializedClockRef.current = true;
    if (initialSession && initialSession.queue[initialSession.queueIndex]) {
      const t = initialSession.queue[initialSession.queueIndex];
      playbackClock.set(initialSession.currentTime, t.durationSeconds || 0);
    }
  }, [initialSession]);

  useEffect(() => {
    libraryStorage.savePrefs({ volume, shuffle, repeat });
  }, [volume, shuffle, repeat]);

  useEffect(() => {
    libraryStorage.savePlayerSession(queue, queueIndex, playbackClock.get().currentTime);
  }, [queue, queueIndex, isPlaying]);

  useEffect(() => {
    const saveBeforeExit = () => {
      libraryStorage.savePlayerSession(
        queueRef.current,
        queueIndexRef.current,
        playbackClock.get().currentTime
      );
    };
    window.addEventListener('beforeunload', saveBeforeExit);
    window.addEventListener('pagehide', saveBeforeExit);
    return () => {
      window.removeEventListener('beforeunload', saveBeforeExit);
      window.removeEventListener('pagehide', saveBeforeExit);
    };
  }, []);

  // Countdown tick for sleep timer
  useEffect(() => {
    if (sleepEndAt === null) {
      setSleepRemainingSec(null);
      return;
    }

    const updateCountdown = () => {
      const diffSec = Math.ceil((sleepEndAt - Date.now()) / 1000);
      if (diffSec <= 0) {
        setSleepEndAt(null);
        setSleepRemainingSec(null);
        setSleepEndOfTrack(false);
        setIsPlaying(false);
      } else {
        setSleepRemainingSec(diffSec);
      }
    };

    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [sleepEndAt]);

  const handleSetSleepTimer = useCallback((minutes: number) => {
    const safeMinutes = Math.max(1, Math.min(480, minutes));
    setSleepEndOfTrack(false);
    setSleepEndAt(Date.now() + safeMinutes * 60 * 1000);
    setSleepRemainingSec(safeMinutes * 60);
  }, []);

  const handleToggleSleepEndOfTrack = useCallback(() => {
    setSleepEndAt(null);
    setSleepRemainingSec(null);
    setSleepEndOfTrack((prev) => !prev);
  }, []);

  const handleCancelSleepTimer = useCallback(() => {
    setSleepEndAt(null);
    setSleepRemainingSec(null);
    setSleepEndOfTrack(false);
  }, []);

  // Fetch lyrics whenever current track changes & lyrics tab or Now Playing view requests it
  const lastLyricsIdRef = useRef<string | null>(null);
  const fetchLyricsForCurrent = useCallback(() => {
    if (!currentTrack) return;
    if (lastLyricsIdRef.current === currentTrack.id) return;
    lastLyricsIdRef.current = currentTrack.id;
    setLyricsLoading(true);
    ytMusicApi
      .getLyrics(currentTrack.id)
      .then((res) => setLyricsData(res))
      .catch(() => setLyricsData({ videoId: currentTrack.id, lyrics: null }))
      .finally(() => setLyricsLoading(false));
  }, [currentTrack]);

  useEffect(() => {
    if (!currentTrack) {
      setLyricsData(null);
      return;
    }
    if (queuePanelOpen && activePanelTab === 'lyrics') {
      fetchLyricsForCurrent();
    }
  }, [currentTrack, queuePanelOpen, activePanelTab, fetchLyricsForCurrent]);

  // Auto-replenish queue for unlimited continuous radio playback (skip when offline)
  const replenishingForRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (queue.length === 0 || queueIndex < 0 || repeat === 'one' || sleepEndOfTrack) return;
    const remaining = queue.length - 1 - queueIndex;
    const seedTrack = queue[queue.length - 1];
    if (remaining <= 2 && seedTrack && replenishingForRef.current !== seedTrack.id) {
      replenishingForRef.current = seedTrack.id;
      ytMusicApi
        .getUpNext(seedTrack.id, {
          title: seedTrack.title,
          artist: seedTrack.artists?.[0]?.name,
          artistId: seedTrack.artists?.[0]?.id,
        })
        .then((res) => {
          if (!res.tracks?.length) return;
          setQueue((prev) => {
            const existingIds = new Set(prev.map((t) => t.id));
            const fresh = res.tracks.filter((t) => !existingIds.has(t.id));
            return fresh.length > 0 ? [...prev, ...fresh] : prev;
          });
        })
        .catch(() => {
          // Ignore transient radio fetch error
        });
    }
  }, [queue, queueIndex, repeat, sleepEndOfTrack]);

  // Play track + populate Up Next radio if single track or short list
  const playTrack = useCallback(
    (track: TrackItem, list?: TrackItem[]) => {
      setPlaybackError(null);

      if (currentTrack?.id === track.id) {
        const nextPlaying = !isPlayingRef.current;
        audioEngineRef.current?.setPlayState(nextPlaying);
        setIsPlaying(nextPlaying);
        return;
      }

      // Synchronously start HTML5 audio inside the user click/tap gesture for mobile browsers
      audioEngineRef.current?.activateTrack(track.id, 0, track);
      recordRecent(track);
      playbackClock.reset(track.durationSeconds || 0);
      setIsPlaying(true);

      if (list && list.length > 0) {
        const foundIdx = list.findIndex((t) => t.id === track.id);
        if (foundIdx >= 0) {
          setQueue(list);
          setQueueIndex(foundIdx);
        } else {
          setQueue([track, ...list]);
          setQueueIndex(0);
        }
      } else {
        setQueue([track]);
        setQueueIndex(0);
        // Fetch live YouTube Music Up Next Radio only when online
        if (typeof navigator === 'undefined' || navigator.onLine) {
          ytMusicApi
            .getUpNext(track.id, {
              title: track.title,
              artist: track.artists?.[0]?.name,
              artistId: track.artists?.[0]?.id,
            })
            .then((res) => {
              if (res.tracks && res.tracks.length > 0) {
                const radio = res.tracks.filter((t) => t.id !== track.id);
                setQueue((prev) => {
                  if (prev[0]?.id !== track.id) return prev;
                  return [track, ...radio];
                });
              }
            })
            .catch(() => {
              // Single track queue fallback
            });
        }
      }
    },
    [currentTrack?.id, recordRecent]
  );
  const playTrackRef = useRef(playTrack);
  playTrackRef.current = playTrack;
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  useEffect(() => {
    return registerSonoraWebMcpTools({
      onNavigate: (nextRoute) => navigateRef.current(nextRoute),
      onPlayTrack: (track, list) => playTrackRef.current(track, list),
    });
  }, []);

  const handleAddToQueue = useCallback((track: TrackItem) => {
    if (queue.length === 0) {
      audioEngineRef.current?.activateTrack(track.id, 0, track);
      playbackClock.reset(track.durationSeconds || 0);
      setQueueIndex(0);
      setIsPlaying(true);
      setQueue([track]);
      return;
    }
    setQueue((prev) => [...prev, track]);
  }, [queue.length]);

  const handleNext = useCallback(() => {
    setPlaybackError(null);
    if (queue.length === 0) return;

    if (repeat === 'one') {
      playbackClock.set(0, playbackClock.get().duration);
      audioEngineRef.current?.seekTo(0, true);
      setSeekRequest({ seconds: 0, nonce: Date.now() });
      setIsPlaying(true);
      return;
    }

    if (shuffle && queue.length > 1) {
      let randomIdx = Math.floor(Math.random() * queue.length);
      if (randomIdx === queueIndex) randomIdx = (queueIndex + 1) % queue.length;
      const nextTrack = queue[randomIdx];
      audioEngineRef.current?.activateTrack(nextTrack.id, 0, nextTrack);
      playbackClock.reset(nextTrack.durationSeconds || 0);
      setQueueIndex(randomIdx);
      recordRecent(nextTrack);
      setIsPlaying(true);
      return;
    }

    if (queueIndex + 1 < queue.length) {
      const nextIdx = queueIndex + 1;
      const nextTrack = queue[nextIdx];
      audioEngineRef.current?.activateTrack(nextTrack.id, 0, nextTrack);
      playbackClock.reset(nextTrack.durationSeconds || 0);
      setQueueIndex(nextIdx);
      recordRecent(nextTrack);
      setIsPlaying(true);
    } else if (repeat === 'all') {
      const firstTrack = queue[0];
      audioEngineRef.current?.activateTrack(firstTrack.id, 0, firstTrack);
      playbackClock.reset(firstTrack.durationSeconds || 0);
      setQueueIndex(0);
      recordRecent(firstTrack);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  }, [queue, queueIndex, repeat, shuffle, recordRecent]);

  const handlePrev = useCallback(() => {
    setPlaybackError(null);
    if (queue.length === 0) return;
    if (playbackClock.get().currentTime > 4) {
      playbackClock.set(0, playbackClock.get().duration);
      audioEngineRef.current?.seekTo(0, true);
      setSeekRequest({ seconds: 0, nonce: Date.now() });
      return;
    }
    if (queueIndex > 0) {
      const prevIdx = queueIndex - 1;
      const prevTrack = queue[prevIdx];
      audioEngineRef.current?.activateTrack(prevTrack.id, 0, prevTrack);
      playbackClock.reset(prevTrack.durationSeconds || 0);
      setQueueIndex(prevIdx);
      recordRecent(prevTrack);
      setIsPlaying(true);
    } else {
      playbackClock.set(0, playbackClock.get().duration);
      audioEngineRef.current?.seekTo(0, true);
      setSeekRequest({ seconds: 0, nonce: Date.now() });
    }
  }, [queue, queueIndex, recordRecent]);

  const handlePlayFromQueue = useCallback(
    (idx: number) => {
      const target = queue[idx];
      if (!target) return;
      setPlaybackError(null);
      audioEngineRef.current?.activateTrack(target.id, 0, target);
      playbackClock.reset(target.durationSeconds || 0);
      setQueueIndex(idx);
      recordRecent(target);
      setIsPlaying(true);
    },
    [queue, recordRecent]
  );

  const handleOpenCreatePlaylist = useCallback(() => {
    setPlaylistModalTrack(null);
    setPlaylistModalOpen(true);
  }, []);

  const handleCreatePlaylistWithTrack = useCallback(
    (track: TrackItem) => {
      setPlaylistModalTrack(track);
      setPlaylistModalOpen(true);
    },
    []
  );

  const handlePlaySingleTrack = useCallback(
    (track: TrackItem) => {
      playTrack(track);
    },
    [playTrack]
  );

  const handleSelectMood = useCallback(
    (mood?: MoodCategory) => {
      navigate({ view: 'moods', selectedMood: mood });
    },
    [navigate]
  );

  const handleSelectLibraryTab = useCallback(
    (tab: 'liked' | 'playlists' | 'recent', playlistId?: string) => {
      navigate({ view: 'library', tab, playlistId });
    },
    [navigate]
  );

  const handleSearchFilterChange = useCallback(
    (filter: SearchFilterType) => {
      if (route.view === 'search') {
        navigate({ view: 'search', query: route.query, filter });
      }
    },
    [navigate, route]
  );

  const handleSearchSubmit = useCallback(
    (query: string) => {
      navigate({ view: 'search', query, filter: 'all' });
    },
    [navigate]
  );

  const handleToggleQueueDrawer = useCallback(() => {
    if (queuePanelOpen && activePanelTab === 'queue') {
      setQueuePanelOpen(false);
    } else {
      setActivePanelTab('queue');
      setQueuePanelOpen(true);
    }
  }, [queuePanelOpen, activePanelTab]);

  const handleTogglePlay = useCallback(() => {
    const next = !isPlayingRef.current;
    audioEngineRef.current?.setPlayState(next);
    setIsPlaying(next);
  }, []);
  const handleMediaPlayPause = useCallback((shouldPlay: boolean) => {
    setIsPlaying(shouldPlay);
  }, []);
  const handleSeek = useCallback((sec: number) => {
    playbackClock.set(sec, playbackClock.get().duration);
    audioEngineRef.current?.seekTo(sec);
    setSeekRequest({ seconds: sec, nonce: Date.now() });
  }, []);
  const handleCloseVideoFrame = useCallback(() => setShowVideo(false), []);
  const handleEngineProgress = useCallback((cur: number, dur: number) => {
    playbackClock.set(cur, dur);
    const now = Date.now();
    if (now - lastSessionSavedAtRef.current >= 4000) {
      lastSessionSavedAtRef.current = now;
      libraryStorage.savePlayerSession(queueRef.current, queueIndexRef.current, cur);
    }
  }, []);
  const handleEnginePlaybackStateChange = useCallback((playing: boolean, buffering: boolean) => {
    setIsPlaying(playing);
    setIsBuffering(buffering);
  }, []);
  const handleEngineEnded = useCallback(() => {
    if (sleepEndOfTrackRef.current) {
      setSleepEndOfTrack(false);
      setIsPlaying(false);
    } else {
      handleNext();
    }
  }, [handleNext]);
  const handleVolumeChange = useCallback(
    (v: number) => {
      setVolume(v);
      if (v > 0 && muted) setMuted(false);
    },
    [muted]
  );
  const handleToggleMute = useCallback(() => setMuted((m) => !m), []);
  const handleToggleShuffle = useCallback(() => setShuffle((s) => !s), []);
  const handleCycleRepeat = useCallback(
    () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    []
  );
  const handleToggleVideo = useCallback(() => setShowVideo((v) => !v), []);
  const handleOpenPanelTab = useCallback(
    (tab: 'queue' | 'lyrics') => {
      if (queuePanelOpen && activePanelTab === tab) {
        setQueuePanelOpen(false);
      } else {
        setActivePanelTab(tab);
        setQueuePanelOpen(true);
      }
    },
    [queuePanelOpen, activePanelTab]
  );
  const handleOpenNowPlaying = useCallback(() => {
    if (currentTrack) setNowPlayingOpen(true);
  }, [currentTrack]);

  const fallbackTriedRef = useRef<Set<string>>(new Set());

  const handlePlaybackError = useCallback(
    (code: number) => {
      if (!currentTrack) {
        setIsPlaying(false);
        setIsBuffering(false);
        return;
      }

      const failedId = currentTrack.id;
      if (!fallbackTriedRef.current.has(failedId)) {
        fallbackTriedRef.current.add(failedId);
        const primaryArtist = currentTrack.artists[0]?.name || '';
        setPlaybackError('Finding playable audio stream...');

        ytMusicApi
          .getFallback(currentTrack.title, primaryArtist, failedId)
          .then((res) => {
            const replacement = res.tracks?.find((t) => !fallbackTriedRef.current.has(t.id));
            if (replacement) {
              setPlaybackError(null);
              const mergedTrack: TrackItem = {
                ...currentTrack,
                id: replacement.id,
                duration: replacement.duration || currentTrack.duration,
              };
              setQueue((prev) =>
                prev.map((item, idx) => (idx === queueIndex ? mergedTrack : item))
              );
              audioEngineRef.current?.activateTrack(replacement.id, 0, mergedTrack);
              setIsPlaying(true);
            } else if (queueRef.current.length > 1 && queueIndexRef.current + 1 < queueRef.current.length) {
              setPlaybackError(null);
              handleNext();
            } else {
              setPlaybackError(
                code === 101 || code === 150
                  ? 'This recording blocks embedded playback.'
                  : 'Track unavailable to stream here.'
              );
              setIsPlaying(false);
              setIsBuffering(false);
            }
          })
          .catch(() => {
            if (queueRef.current.length > 1 && queueIndexRef.current + 1 < queueRef.current.length) {
              setPlaybackError(null);
              handleNext();
            } else {
              setPlaybackError('Track unavailable to stream here.');
              setIsPlaying(false);
              setIsBuffering(false);
            }
          });
        return;
      }

      if (queueRef.current.length > 1 && queueIndexRef.current + 1 < queueRef.current.length) {
        setPlaybackError(null);
        handleNext();
        return;
      }

      setPlaybackError(
        code === 101 || code === 150
          ? 'This recording blocks embedded playback.'
          : 'Track unavailable to stream here.'
      );
      setIsPlaying(false);
      setIsBuffering(false);
    },
    [currentTrack, queueIndex, handleNext]
  );

  const pageTitle = useMemo(() => {
    switch (route.view) {
      case 'home':
        return 'Home';
      case 'explore':
        return 'Explore';
      case 'charts':
        return 'Trending Charts';
      case 'songs':
        return 'Songs';
      case 'albums':
        return 'Albums';
      case 'artists':
        return 'Artists';
      case 'playlists':
        return route.selectedMood ? route.selectedMood.title : 'Playlists';
      case 'moods':
        return route.selectedMood ? route.selectedMood.title : 'Moods & Genres';
      case 'phonk':
        return 'Phonk & Drift Station';
      case 'library':
        return 'Your Library';
      case 'downloads':
        return 'Download Library';
      case 'search':
        return route.query ? `Search: ${route.query}` : 'Search';
      case 'song':
        return 'Song';
      case 'album':
        return 'Album';
      case 'playlist':
        return 'Playlist';
      case 'artist':
        return 'Artist';
    }
  }, [route]);

  const mainScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
    const currentPath = pathnameFromRoute(route) || '/';

    if (route.view === 'song' || route.view === 'album' || route.view === 'artist' || route.view === 'playlist') {
      applyClientSeo({
        title: `${pageTitle} | Meloori`,
        description: 'Every Mood Has a Melody. Explore music on Meloori — search songs, discover albums and artists, and build custom playlists.',
        canonicalPath: currentPath,
        schema: buildHomeGraph(),
      });
      return;
    }

    const homeTracks =
      homeData?.sections.flatMap((s) => s.tracks || []).slice(0, 12) || [];
    const homeCards =
      homeData?.sections.flatMap((s) => s.cards || []) || [];
    const albumCards = [
      ...(exploreData?.newReleases || []),
      ...homeCards.filter((c) => c.itemType === 'album'),
    ].slice(0, 12);
    const playlistCards = homeCards.filter((c) => c.itemType === 'playlist').slice(0, 12);
    const trendingTracks = (exploreData?.trending || homeTracks).slice(0, 12);

    const trackToSchemaItem = (t: TrackItem) => ({
      type: 'MusicRecording' as const,
      name: t.title,
      url: `${SITE_URL}/song/${encodeURIComponent(t.id)}`,
      image: t.thumbnail,
    });

    const seoByView: Record<
      Exclude<ViewRoute['view'], 'song' | 'album' | 'artist' | 'playlist'>,
      { title: string; description: string; ogDescription?: string; robots?: string; schema: Record<string, unknown> | null }
    > = {
      home: {
        title: 'Meloori - Every Mood Has a Melody',
        description:
          'Every Mood Has a Melody. Explore music on Meloori — search songs, discover albums and artists, create playlists and enjoy your favorite music.',
        ogDescription: 'Every Mood Has a Melody. Discover songs, albums, artists and playlists on Meloori.',
        schema: buildHomeGraph(),
      },
      songs: {
        title: 'Songs - Listen to Top Tracks | Meloori',
        description:
          'Stream trending songs and popular music tracks on Meloori. Listen instantly and build your playlists.',
        schema: buildCollectionPageGraph({
          name: 'Songs on Meloori',
          description: 'Stream trending songs and popular music tracks on Meloori. Listen instantly and build your playlists.',
          path: '/songs',
          items: homeTracks.map(trackToSchemaItem),
        }),
      },
      albums: {
        title: 'Albums - Discover New Music Releases | Meloori',
        description:
          'Browse new album releases, singles, and complete tracklists on Meloori.',
        schema: buildCollectionPageGraph({
          name: 'Albums on Meloori',
          description: 'Browse new album releases, singles, and complete tracklists on Meloori.',
          path: '/albums',
          items: albumCards.map(mediaCardToSchemaItem),
        }),
      },
      artists: {
        title: 'Artists - Explore Top Musicians | Meloori',
        description:
          'Discover popular artists, top songs, albums, and discographies on Meloori.',
        schema: buildCollectionPageGraph({
          name: 'Artists on Meloori',
          description: 'Discover popular artists, top songs, albums, and discographies on Meloori.',
          path: '/artists',
        }),
      },
      playlists: {
        title: 'Playlists - Curated Moods & Mixes | Meloori',
        description:
          'Explore curated playlists, moods, workout mixes, and radio stations on Meloori.',
        schema: buildCollectionPageGraph({
          name: 'Playlists on Meloori',
          description: 'Explore curated playlists, moods, workout mixes, and radio stations on Meloori.',
          path: '/playlists',
          items: playlistCards.map(mediaCardToSchemaItem),
        }),
      },
      explore: {
        title: 'Explore Music, Albums & Genres | Meloori',
        description:
          'Explore new music releases, trending tracks, featured genres, and curated playlists on Meloori.',
        schema: buildCollectionPageGraph({
          name: 'Explore Music on Meloori',
          description: 'Explore new music releases, trending tracks, featured genres, and curated playlists on Meloori.',
          path: '/explore',
          items: (exploreData?.newReleases || []).slice(0, 12).map(mediaCardToSchemaItem),
        }),
      },
      charts: {
        title: 'Trending Music Charts & Top Songs | Meloori',
        description:
          'Listen to the latest top charts, viral songs, and trending music videos worldwide on Meloori.',
        schema: buildCollectionPageGraph({
          name: 'Trending Music Charts on Meloori',
          description: 'Listen to the latest top charts, viral songs, and trending music videos worldwide on Meloori.',
          path: '/charts',
          items: trendingTracks.map(trackToSchemaItem),
        }),
      },
      moods: {
        title: 'Moods, Genres & Curated Radio Mixes | Meloori',
        description:
          'Every Mood Has a Melody. Browse mood playlists, workout beats, chill vibes, phonk, lo-fi, and music genres on Meloori.',
        schema: buildCollectionPageGraph({
          name: 'Moods & Genres on Meloori',
          description: 'Browse mood playlists, workout beats, chill vibes, phonk, lo-fi, and music genres on Meloori.',
          path: '/moods',
        }),
      },
      phonk: {
        title: 'Phonk Music Hub — Brazilian, Drift & Aggressive Phonk | Meloori',
        description:
          'Listen to Brazilian Phonk, Drift Phonk, Aggressive Phonk, Memphis Phonk, Dark Phonk, Atmospheric Phonk, Workout Phonk, Night Drive Phonk, Slowed Phonk, and Viral Phonk on Meloori.',
        schema: buildCollectionPageGraph({
          name: 'Phonk Music Hub on Meloori',
          description: 'Dedicated Phonk Music station covering Brazilian Phonk, Drift Phonk, Aggressive Phonk, Memphis Phonk, Dark Phonk, and more.',
          path: '/phonk',
        }),
      },
      library: {
        title: 'Your Music Library | Meloori',
        description: 'Access your liked songs, listening history, and custom playlists on Meloori.',
        robots: 'noindex, follow',
        schema: null,
      },
      downloads: {
        title: 'Download Library & Offline Audio | Meloori',
        description: 'Listen to your saved offline songs, podcasts, and audiobooks on Meloori.',
        robots: 'noindex, follow',
        schema: null,
      },
      search: {
        title: `${pageTitle} | Meloori`,
        description: 'Search songs, albums, artists, and playlists on Meloori.',
        robots: 'noindex, follow',
        schema: null,
      },
    };

    const cfg = seoByView[route.view];
    applyClientSeo({
      title: cfg.title,
      description: cfg.description,
      ogDescription: cfg.ogDescription,
      canonicalPath: currentPath,
      robots: cfg.robots || 'index, follow',
      schema: cfg.schema,
    });
  }, [route, pageTitle, homeData, exploreData]);

  return (
    <DownloadProvider>
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-black text-[#F4F4F6]">
      <div className="flex-1 min-h-0 flex">
        <Sidebar
          route={route}
          onNavigate={navigate}
          userPlaylists={userPlaylists}
          likedCount={likedTracks.length}
          recentCount={recentTracks.length}
          onOpenCreatePlaylist={handleOpenCreatePlaylist}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <TopBar
            pageTitle={pageTitle}
            canGoBack={historyIndex > 0}
            onGoBack={goBack}
            searchQuery={route.view === 'search' ? route.query : ''}
            onSearchSubmit={handleSearchSubmit}
            mobileNavOpen={mobileNavOpen}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            queueOpen={queuePanelOpen}
            onToggleQueue={handleToggleQueueDrawer}
            queueCount={Math.max(0, queue.length - Math.max(0, queueIndex + 1))}
          />

          <div className="flex-1 min-h-0 flex">
            <main
              id="main-content"
              tabIndex={-1}
              ref={mainScrollRef}
              className="flex-1 min-w-0 overflow-y-auto px-4 md:px-8 pt-5 bg-black"
            >
              <div className="max-w-[1280px] mx-auto">
                {route.view === 'home' && (
                  <HomeView
                    data={homeData}
                    loading={homeLoading}
                    error={homeError}
                    onRetry={retryHome}
                    currentTrack={currentTrack}
                    isPlaying={isPlaying}
                    likedIds={likedIds}
                    recentTracks={recentTracks}
                    userPlaylists={userPlaylists}
                    onPlayTrack={playTrack}
                    onToggleLike={toggleLike}
                    onAddToQueue={handleAddToQueue}
                    onAddToPlaylist={handleAddToPlaylist}
                    onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
                    onNavigate={navigate}
                  />
                )}

                {route.view !== 'home' && (
                  <Suspense fallback={<ViewFallback />}>
                    {(route.view === 'explore' || route.view === 'albums') && (
                      <ExploreView
                        data={exploreData}
                        loading={exploreLoading}
                        error={exploreError}
                        onRetry={retryExplore}
                        currentTrack={currentTrack}
                        isPlaying={isPlaying}
                        likedIds={likedIds}
                        userPlaylists={userPlaylists}
                        onPlayTrack={playTrack}
                        onToggleLike={toggleLike}
                        onAddToQueue={handleAddToQueue}
                        onAddToPlaylist={handleAddToPlaylist}
                        onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
                        onNavigate={navigate}
                        onSelectMood={handleSelectMood}
                      />
                    )}

                    {(route.view === 'charts' || route.view === 'songs') && (
                      <ChartsView
                        data={exploreData}
                        loading={exploreLoading}
                        error={exploreError}
                        onRetry={retryExplore}
                        currentTrack={currentTrack}
                        isPlaying={isPlaying}
                        likedIds={likedIds}
                        userPlaylists={userPlaylists}
                        onPlayTrack={playTrack}
                        onToggleLike={toggleLike}
                        onAddToQueue={handleAddToQueue}
                        onAddToPlaylist={handleAddToPlaylist}
                        onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
                        onNavigate={navigate}
                      />
                    )}

                    {route.view === 'artists' && <ArtistsView onNavigate={navigate} />}

                    {(route.view === 'moods' || route.view === 'playlists') && (
                      <MoodsView
                        moods={exploreData?.moods || []}
                        selectedMood={route.selectedMood}
                        onSelectMood={handleSelectMood}
                        onNavigate={navigate}
                        onPlayTrack={handlePlaySingleTrack}
                      />
                    )}

                    {route.view === 'phonk' && (
                      <PhonkView
                        initialSubgenre={route.subgenre}
                        currentTrack={currentTrack}
                        isPlaying={isPlaying}
                        likedIds={likedIds}
                        userPlaylists={userPlaylists}
                        onPlayTrack={playTrack}
                        onToggleLike={toggleLike}
                        onAddToQueue={handleAddToQueue}
                        onAddToPlaylist={handleAddToPlaylist}
                        onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
                        onNavigate={navigate}
                      />
                    )}

                    {route.view === 'song' && (
                      <SongView
                        id={route.id}
                        currentTrack={currentTrack}
                        isPlaying={isPlaying}
                        likedIds={likedIds}
                        userPlaylists={userPlaylists}
                        onPlayTrack={playTrack}
                        onToggleLike={toggleLike}
                        onAddToQueue={handleAddToQueue}
                        onAddToPlaylist={handleAddToPlaylist}
                        onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
                        onNavigate={navigate}
                      />
                    )}

                    {route.view === 'search' && (
                      <SearchView
                        query={route.query}
                        filter={route.filter}
                        onFilterChange={handleSearchFilterChange}
                        onSearchSubmit={handleSearchSubmit}
                        currentTrack={currentTrack}
                        isPlaying={isPlaying}
                        likedIds={likedIds}
                        userPlaylists={userPlaylists}
                        onPlayTrack={playTrack}
                        onToggleLike={toggleLike}
                        onAddToQueue={handleAddToQueue}
                        onAddToPlaylist={handleAddToPlaylist}
                        onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
                        onNavigate={navigate}
                      />
                    )}

                    {(route.view === 'album' || route.view === 'playlist' || route.view === 'artist') && (
                      <DetailView
                        mode={route.view}
                        id={route.id}
                        currentTrack={currentTrack}
                        isPlaying={isPlaying}
                        likedIds={likedIds}
                        userPlaylists={userPlaylists}
                        onPlayTrack={playTrack}
                        onToggleLike={toggleLike}
                        onAddToQueue={handleAddToQueue}
                        onAddToPlaylist={handleAddToPlaylist}
                        onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
                        onNavigate={navigate}
                      />
                    )}

                    {route.view === 'library' && (
                      <LibraryView
                        tab={route.tab || 'liked'}
                        selectedPlaylistId={route.playlistId}
                        likedTracks={likedTracks}
                        recentTracks={recentTracks}
                        userPlaylists={userPlaylists}
                        currentTrack={currentTrack}
                        isPlaying={isPlaying}
                        likedIds={likedIds}
                        onSelectTab={handleSelectLibraryTab}
                        onPlayTrack={playTrack}
                        onToggleLike={toggleLike}
                        onAddToQueue={handleAddToQueue}
                        onAddToPlaylist={handleAddToPlaylist}
                        onRemoveFromPlaylist={handleRemoveFromPlaylist}
                        onDeletePlaylist={handleDeletePlaylist}
                        onOpenCreatePlaylist={handleOpenCreatePlaylist}
                        onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
                        onNavigate={navigate}
                      />
                    )}

                    {route.view === 'downloads' && (
                      <DownloadsView
                        initialCategory={route.category}
                        currentTrack={currentTrack}
                        isPlaying={isPlaying}
                        onPlayTrack={playTrack}
                        onNavigate={navigate}
                      />
                    )}
                  </Suspense>
                )}
              </div>
            </main>

            {queuePanelOpen && (
              <Suspense fallback={null}>
                <QueuePanel
                  open={queuePanelOpen}
                  activeTab={activePanelTab}
                  onTabChange={setActivePanelTab}
                  onClose={() => setQueuePanelOpen(false)}
                  currentTrack={currentTrack}
                  queue={queue}
                  queueIndex={queueIndex}
                  onPlayFromQueue={handlePlayFromQueue}
                  onRemoveFromQueue={(idx) => {
                    setQueue((prev) => prev.filter((_, i) => i !== idx));
                    if (idx < queueIndex) setQueueIndex((i) => i - 1);
                  }}
                  onClearUpcoming={() => {
                    setQueue((prev) => (queueIndex >= 0 ? prev.slice(0, queueIndex + 1) : []));
                  }}
                  lyricsData={lyricsData}
                  lyricsLoading={lyricsLoading}
                />
              </Suspense>
            )}
          </div>
        </div>
      </div>

      <YouTubeAudioEngine
        ref={audioEngineRef}
        videoId={currentTrack?.id || null}
        track={currentTrack}
        isPlaying={isPlaying}
        initialStartSeconds={initialStartSecondsRef.current}
        volume={volume}
        muted={muted}
        seekRequest={seekRequest}
        showVideoFrame={showVideo}
        onCloseVideoFrame={handleCloseVideoFrame}
        onProgress={handleEngineProgress}
        onPlaybackStateChange={handleEnginePlaybackStateChange}
        onEnded={handleEngineEnded}
        onPlaybackError={handlePlaybackError}
        onMediaPlayPause={handleMediaPlayPause}
        onMediaNext={handleNext}
        onMediaPrev={handlePrev}
        onMediaSeekTo={handleSeek}
        trackTitle={currentTrack?.title}
      />

      <OfflineIndicator />

      <PlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        isBuffering={isBuffering}
        volume={volume}
        muted={muted}
        shuffle={shuffle}
        repeat={repeat}
        isLiked={currentTrack ? likedIds.has(currentTrack.id) : false}
        showVideo={showVideo}
        queueOpen={queuePanelOpen}
        activePanelTab={activePanelTab}
        playbackError={playbackError}
        sleepRemainingSec={sleepRemainingSec}
        sleepEndOfTrack={sleepEndOfTrack}
        onSetSleepTimer={handleSetSleepTimer}
        onToggleSleepEndOfTrack={handleToggleSleepEndOfTrack}
        onCancelSleepTimer={handleCancelSleepTimer}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={handleCycleRepeat}
        onToggleLike={toggleLike}
        onToggleVideo={handleToggleVideo}
        onOpenPanelTab={handleOpenPanelTab}
        onOpenNowPlaying={handleOpenNowPlaying}
        onNavigate={navigate}
      />

      <MobileBottomNav
        route={route}
        onNavigate={navigate}
        onOpenLibrary={openLibrary}
        onOpenCreatePlaylist={handleOpenCreatePlaylist}
      />

      {nowPlayingOpen && (
        <Suspense fallback={null}>
          <NowPlayingView
            open={nowPlayingOpen}
            track={currentTrack}
            isPlaying={isPlaying}
            isBuffering={isBuffering}
            volume={volume}
            muted={muted}
            shuffle={shuffle}
            repeat={repeat}
            isLiked={currentTrack ? likedIds.has(currentTrack.id) : false}
            showVideo={showVideo}
            sleepRemainingSec={sleepRemainingSec}
            sleepEndOfTrack={sleepEndOfTrack}
            queue={queue}
            queueIndex={queueIndex}
            lyricsData={lyricsData}
            lyricsLoading={lyricsLoading}
            onClose={() => setNowPlayingOpen(false)}
            onTogglePlay={handleTogglePlay}
            onPrev={handlePrev}
            onNext={handleNext}
            onSeek={handleSeek}
            onVolumeChange={handleVolumeChange}
            onToggleMute={handleToggleMute}
            onToggleShuffle={handleToggleShuffle}
            onCycleRepeat={handleCycleRepeat}
            onToggleLike={toggleLike}
            onToggleVideo={handleToggleVideo}
            onSetSleepTimer={handleSetSleepTimer}
            onToggleSleepEndOfTrack={handleToggleSleepEndOfTrack}
            onCancelSleepTimer={handleCancelSleepTimer}
            onPlayFromQueue={handlePlayFromQueue}
            onRequestLyrics={fetchLyricsForCurrent}
            onNavigate={navigate}
          />
        </Suspense>
      )}

      {playlistModalOpen && (
        <Suspense fallback={null}>
          <CreatePlaylistModal
            open={playlistModalOpen}
            initialTrack={playlistModalTrack}
            onClose={() => setPlaylistModalOpen(false)}
            onCreate={handleCreatePlaylist}
          />
        </Suspense>
      )}
      <Analytics />
    </div>
    </DownloadProvider>
  );
}

