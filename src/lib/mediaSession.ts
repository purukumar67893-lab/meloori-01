import type { TrackItem } from '../types/music';

export interface MediaSessionHandlers {
  onPlay: () => void;
  onPause: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeekTo: (seconds: number) => void;
  onSeekBy: (offsetSeconds: number) => void;
}

function toAbsoluteArtworkUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) {
    return typeof window !== 'undefined' ? `${window.location.origin}${trimmed}` : trimmed;
  }
  return trimmed;
}

function buildMediaArtwork(thumbnail?: string): MediaImage[] {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://meloori.vercel.app';
  const fallbackPng512 = `${origin}/pwa-512x512.png`;
  const fallbackPng192 = `${origin}/pwa-192x192.png`;
  const baseUrl = toAbsoluteArtworkUrl(thumbnail || '/pwa-512x512.png');
  if (!baseUrl) {
    return [
      { src: fallbackPng192, sizes: '192x192', type: 'image/png' },
      { src: fallbackPng512, sizes: '512x512', type: 'image/png' },
    ];
  }

  if (baseUrl.includes('googleusercontent.com') || baseUrl.includes('ggpht.com')) {
    const sizes = [96, 128, 192, 256, 384, 512];
    const sized: MediaImage[] = sizes.map((size) => ({
      src: baseUrl.replace(/=w\d+-h\d+([^&]*)/, `=w${size}-h${size}$1`),
      sizes: `${size}x${size}`,
      type: 'image/jpeg',
    }));
    sized.push({ src: fallbackPng512, sizes: '512x512', type: 'image/png' });
    return sized;
  }

  if (baseUrl.includes('i.ytimg.com/vi/')) {
    return [
      { src: baseUrl.replace(/\/[^/]+\.jpg(\?.*)?$/, '/mqdefault.jpg$1'), sizes: '320x180', type: 'image/jpeg' },
      { src: baseUrl.replace(/\/[^/]+\.jpg(\?.*)?$/, '/hqdefault.jpg$1'), sizes: '480x360', type: 'image/jpeg' },
      { src: baseUrl, sizes: '512x512', type: 'image/jpeg' },
      { src: fallbackPng512, sizes: '512x512', type: 'image/png' },
    ];
  }

  const inferredType = baseUrl.endsWith('.png') ? 'image/png' : 'image/jpeg';
  return [
    { src: baseUrl, sizes: '512x512', type: inferredType },
    { src: baseUrl, sizes: '192x192', type: inferredType },
    { src: fallbackPng512, sizes: '512x512', type: 'image/png' },
  ];
}

export function isMediaSessionSupported(): boolean {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator;
}

export function updateMediaSessionMetadata(track: TrackItem | null): void {
  if (!isMediaSessionSupported() || typeof MediaMetadata === 'undefined') return;
  try {
    if (!track) {
      navigator.mediaSession.metadata = null;
      return;
    }

    const artistText =
      track.artists
        .map((a) => a.name)
        .filter(Boolean)
        .join(', ') || 'Meloori';

    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title || 'Meloori',
      artist: artistText,
      album: track.album?.name || 'Meloori',
      artwork: buildMediaArtwork(track.thumbnail),
    });
  } catch {
    // Ignore MediaMetadata errors on older browser engines
  }
}

export function updateMediaSessionPlaybackState(state: 'playing' | 'paused' | 'none'): void {
  if (!isMediaSessionSupported()) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    // Ignore unsupported playbackState assignments
  }
}

export function updateMediaSessionPositionState(
  durationSeconds: number,
  positionSeconds: number,
  playbackRate = 1
): void {
  if (!isMediaSessionSupported()) return;
  const ms = navigator.mediaSession;
  if (typeof ms.setPositionState !== 'function') return;

  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
  const safeDuration = Math.max(0.01, durationSeconds);
  const safePosition = Number.isFinite(positionSeconds)
    ? Math.min(safeDuration, Math.max(0, positionSeconds))
    : 0;
  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;

  try {
    ms.setPositionState({
      duration: safeDuration,
      playbackRate: safeRate,
      position: safePosition,
    });
  } catch {
    // Some mobile browsers throw if position exceeds duration briefly during transitions
  }
}

export function registerMediaSessionHandlers(handlers: MediaSessionHandlers): () => void {
  if (!isMediaSessionSupported()) return () => {};
  const ms = navigator.mediaSession;

  const setHandler = (
    action: MediaSessionAction,
    handler: MediaSessionActionHandler | null
  ) => {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      // Action unsupported in this browser version
    }
  };

  setHandler('play', () => handlers.onPlay());
  setHandler('pause', () => handlers.onPause());
  setHandler('nexttrack', () => handlers.onNext());
  setHandler('previoustrack', () => handlers.onPrev());
  setHandler('seekbackward', (details) => {
    const offset = typeof details?.seekOffset === 'number' && details.seekOffset > 0 ? details.seekOffset : 10;
    handlers.onSeekBy(-offset);
  });
  setHandler('seekforward', (details) => {
    const offset = typeof details?.seekOffset === 'number' && details.seekOffset > 0 ? details.seekOffset : 10;
    handlers.onSeekBy(offset);
  });
  setHandler('seekto', (details) => {
    if (typeof details?.seekTime === 'number' && Number.isFinite(details.seekTime)) {
      handlers.onSeekTo(Math.max(0, details.seekTime));
    }
  });

  return () => {
    setHandler('play', null);
    setHandler('pause', null);
    setHandler('nexttrack', null);
    setHandler('previoustrack', null);
    setHandler('seekbackward', null);
    setHandler('seekforward', null);
    setHandler('seekto', null);
  };
}
