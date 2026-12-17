import type {
  AlbumDetailResponse,
  ArtistDetailResponse,
  DownloadCatalogResponse,
  DownloadCategory,
  DownloadResolveResponse,
  ExploreResponse,
  GenreFeedResponse,
  HomeFeedResponse,
  LyricsResponse,
  MoodDetailResponse,
  PhonkHubResponse,
  PlaylistDetailResponse,
  SearchFilterType,
  SearchMoreResponse,
  SearchResponse,
  SongDetailResponse,
  TrackItem,
} from '../types/music';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.error || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

export function getLocalDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const ytMusicApi = {
  getHome: (dateKey = getLocalDateKey(), refresh = false) =>
    fetchJson<HomeFeedResponse>(
      `/api/ytmusic/home?date=${encodeURIComponent(dateKey)}${refresh ? '&refresh=1' : ''}`
    ),
  getGenre: (slug: string) =>
    fetchJson<GenreFeedResponse>(`/api/ytmusic/genre/${encodeURIComponent(slug)}`),
  getPhonkHub: (subgenre = 'brazilian-phonk') =>
    fetchJson<PhonkHubResponse>(`/api/ytmusic/phonk?subgenre=${encodeURIComponent(subgenre)}`),
  getExplore: (dateKey = getLocalDateKey(), refresh = false) =>
    fetchJson<ExploreResponse>(
      `/api/ytmusic/explore?date=${encodeURIComponent(dateKey)}${refresh ? '&refresh=1' : ''}`
    ),
  getMood: (browseId: string, params: string) =>
    fetchJson<MoodDetailResponse>(
      `/api/ytmusic/mood?browseId=${encodeURIComponent(browseId)}&params=${encodeURIComponent(params)}`
    ),
  getSuggestions: (q: string) =>
    fetchJson<{ suggestions: string[] }>(`/api/ytmusic/suggestions?q=${encodeURIComponent(q)}`),
  search: (q: string, type: SearchFilterType = 'all') =>
    fetchJson<SearchResponse>(`/api/ytmusic/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}`),
  searchMore: (token: string, type: SearchFilterType) =>
    fetchJson<SearchMoreResponse>(
      `/api/ytmusic/search-more?token=${encodeURIComponent(token)}&type=${encodeURIComponent(type)}`
    ),
  getFallback: (title: string, artist: string, excludeId: string) =>
    fetchJson<{ tracks: TrackItem[] }>(
      `/api/ytmusic/fallback?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&excludeId=${encodeURIComponent(excludeId)}`
    ),
  getSong: (id: string) => fetchJson<SongDetailResponse>(`/api/ytmusic/song/${encodeURIComponent(id)}`),
  getAlbum: (id: string) => fetchJson<AlbumDetailResponse>(`/api/ytmusic/album/${encodeURIComponent(id)}`),
  getPlaylist: (id: string) => fetchJson<PlaylistDetailResponse>(`/api/ytmusic/playlist/${encodeURIComponent(id)}`),
  getArtist: (id: string) => fetchJson<ArtistDetailResponse>(`/api/ytmusic/artist/${encodeURIComponent(id)}`),
  getUpNext: (videoId: string, hints?: { title?: string; artist?: string; artistId?: string }) => {
    const params = new URLSearchParams();
    if (hints?.title) params.set('title', hints.title);
    if (hints?.artist) params.set('artist', hints.artist);
    if (hints?.artistId) params.set('artistId', hints.artistId);
    const qs = params.toString();
    return fetchJson<{ tracks: TrackItem[] }>(
      `/api/ytmusic/up-next/${encodeURIComponent(videoId)}${qs ? `?${qs}` : ''}`
    );
  },
  getLyrics: (videoId: string) => fetchJson<LyricsResponse>(`/api/ytmusic/lyrics/${encodeURIComponent(videoId)}`),
  getDownloadCatalog: (category: DownloadCategory = 'all', q = '') => {
    const params = new URLSearchParams({ category });
    if (q.trim()) params.set('q', q.trim());
    return fetchJson<DownloadCatalogResponse>(`/api/downloads/catalog?${params.toString()}`);
  },
  resolveDownload: (track: TrackItem) => {
    const params = new URLSearchParams();
    if (track.title) params.set('title', track.title);
    if (track.artists?.[0]?.name) params.set('artist', track.artists[0].name);
    if (track.thumbnail) params.set('thumbnail', track.thumbnail);
    if (track.audioUrl) params.set('audioUrl', track.audioUrl);
    if (track.sourceProvider) params.set('sourceProvider', track.sourceProvider);
    if (track.audioFormat) params.set('audioFormat', track.audioFormat);
    if (track.mimeType) params.set('mimeType', track.mimeType);
    if (typeof track.fileSizeBytes === 'number') params.set('fileSizeBytes', String(track.fileSizeBytes));
    if (typeof track.isDownloadable === 'boolean') params.set('isDownloadable', String(track.isDownloadable));
    const qs = params.toString();
    return fetchJson<DownloadResolveResponse>(
      `/api/downloads/resolve/${encodeURIComponent(track.id)}${qs ? `?${qs}` : ''}`
    );
  },
  checkDownloadsBatch: (tracks: TrackItem[]) =>
    fetchJson<{ results: Record<string, DownloadResolveResponse> }>('/api/downloads/check-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tracks: tracks.map((t) => ({
          id: t.id,
          title: t.title,
          artists: t.artists,
          thumbnail: t.thumbnail,
          duration: t.duration,
          durationSeconds: t.durationSeconds,
          audioUrl: t.audioUrl,
          sourceProvider: t.sourceProvider,
          audioFormat: t.audioFormat,
          mimeType: t.mimeType,
          fileSizeBytes: t.fileSizeBytes,
          isDownloadable: t.isDownloadable,
        })),
      }),
    }),
  buildDownloadFileUrl: (track: TrackItem) => {
    const params = new URLSearchParams();
    if (track.title) params.set('title', track.title);
    if (track.artists?.[0]?.name) params.set('artist', track.artists[0].name);
    if (track.audioUrl) params.set('audioUrl', track.audioUrl);
    if (track.sourceProvider) params.set('sourceProvider', track.sourceProvider);
    const qs = params.toString();
    return `/api/ytmusic/download/${encodeURIComponent(track.id)}${qs ? `?${qs}` : ''}`;
  },
};
