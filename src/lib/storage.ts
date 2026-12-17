import type { TrackItem, UserPlaylist } from '../types/music';
import { STUDIO_ASSETS } from './assets';

const LIKED_KEY = 'sonora_liked_tracks_v1';
const RECENT_KEY = 'sonora_recent_tracks_v1';
const PLAYLISTS_KEY = 'sonora_user_playlists_v1';
const PREFS_KEY = 'sonora_player_prefs_v1';
const SESSION_KEY = 'meloori_player_session_v1';

export const DEFAULT_COVERS = [
  STUDIO_ASSETS.coverLateNightVinyl,
  STUDIO_ASSETS.coverAcousticSession,
];

export interface PlayerPrefs {
  volume: number;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
}

export interface PlayerSession {
  queue: TrackItem[];
  queueIndex: number;
  currentTime: number;
  updatedAt: number;
}

function safeParse<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSave<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

export const libraryStorage = {
  getLikedTracks: (): TrackItem[] => safeParse<TrackItem[]>(LIKED_KEY, []),
  saveLikedTracks: (tracks: TrackItem[]) => safeSave(LIKED_KEY, tracks),

  getRecentTracks: (): TrackItem[] => safeParse<TrackItem[]>(RECENT_KEY, []),
  saveRecentTracks: (tracks: TrackItem[]) => safeSave(RECENT_KEY, tracks.slice(0, 50)),

  getPlaylists: (): UserPlaylist[] => safeParse<UserPlaylist[]>(PLAYLISTS_KEY, []),
  savePlaylists: (playlists: UserPlaylist[]) => safeSave(PLAYLISTS_KEY, playlists),

  getPrefs: (): PlayerPrefs =>
    safeParse<PlayerPrefs>(PREFS_KEY, {
      volume: 80,
      shuffle: false,
      repeat: 'off',
    }),
  savePrefs: (prefs: PlayerPrefs) => safeSave(PREFS_KEY, prefs),

  getPlayerSession: (): PlayerSession | null => {
    const parsed = safeParse<PlayerSession | null>(SESSION_KEY, null);
    if (!parsed || !Array.isArray(parsed.queue) || parsed.queue.length === 0) {
      return null;
    }
    const idx =
      typeof parsed.queueIndex === 'number' &&
      parsed.queueIndex >= 0 &&
      parsed.queueIndex < parsed.queue.length
        ? parsed.queueIndex
        : 0;
    const currentTime =
      typeof parsed.currentTime === 'number' && Number.isFinite(parsed.currentTime) && parsed.currentTime >= 0
        ? parsed.currentTime
        : 0;
    return {
      queue: parsed.queue.slice(0, 50),
      queueIndex: Math.min(idx, 49),
      currentTime,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  },
  savePlayerSession: (queue: TrackItem[], queueIndex: number, currentTime: number) => {
    if (!Array.isArray(queue) || queue.length === 0 || queueIndex < 0 || queueIndex >= queue.length) {
      try {
        localStorage.removeItem(SESSION_KEY);
      } catch {
        // Ignore
      }
      return;
    }
    const trimmedQueue = queue.slice(0, 50);
    const safeIdx = Math.max(0, Math.min(trimmedQueue.length - 1, queueIndex));
    safeSave<PlayerSession>(SESSION_KEY, {
      queue: trimmedQueue,
      queueIndex: safeIdx,
      currentTime: Number.isFinite(currentTime) && currentTime >= 0 ? Math.floor(currentTime) : 0,
      updatedAt: Date.now(),
    });
  },
};
