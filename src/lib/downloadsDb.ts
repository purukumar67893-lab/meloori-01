import type { DownloadedTrackMeta, TrackItem } from '../types/music';

const DB_NAME = 'meloori_downloads_v1';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_AUDIO = 'audio';
const LS_META_KEY = 'meloori_download_library_v1';

interface AudioRecord {
  id: string;
  blob: Blob;
}

const blobUrlCache = new Map<string, string>();
const knownDownloadedIds = new Set<string>();

function readMetaFallback(): DownloadedTrackMeta[] {
  try {
    const raw = localStorage.getItem(LS_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DownloadedTrackMeta[]) : [];
  } catch {
    return [];
  }
}

function writeMetaFallback(list: DownloadedTrackMeta[]): void {
  try {
    localStorage.setItem(LS_META_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors on metadata mirror
  }
  knownDownloadedIds.clear();
  for (const item of list) {
    if (item?.id) knownDownloadedIds.add(item.id);
  }
}

// Seed known IDs synchronously on module load so background player knows immediately
for (const item of readMetaFallback()) {
  if (item?.id) knownDownloadedIds.add(item.id);
}

function openDownloadsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline storage'));
  });
}

export async function getAllDownloadedMeta(): Promise<DownloadedTrackMeta[]> {
  try {
    const db = await openDownloadsDb();
    const list = await new Promise<DownloadedTrackMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const store = tx.objectStore(STORE_META);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as DownloadedTrackMeta[]) || []);
      req.onerror = () => reject(req.error || new Error('Failed to read download library'));
    });
    const sorted = [...list].sort(
      (a, b) => new Date(b.downloadedAt).getTime() - new Date(a.downloadedAt).getTime()
    );
    writeMetaFallback(sorted);
    return sorted;
  } catch {
    return readMetaFallback();
  }
}

export async function getDownloadedBlob(trackId: string): Promise<Blob | null> {
  try {
    const db = await openDownloadsDb();
    const rec = await new Promise<AudioRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const store = tx.objectStore(STORE_AUDIO);
      const req = store.get(trackId);
      req.onsuccess = () => resolve(req.result as AudioRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    return rec?.blob || null;
  } catch {
    return null;
  }
}

export async function saveDownloadedTrack(meta: DownloadedTrackMeta, blob: Blob): Promise<void> {
  const db = await openDownloadsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_AUDIO], 'readwrite');
    tx.objectStore(STORE_META).put(meta);
    tx.objectStore(STORE_AUDIO).put({ id: meta.id, blob } satisfies AudioRecord);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store downloaded audio'));
    tx.onabort = () => reject(tx.error || new Error('Download storage aborted'));
  });

  const existingUrl = blobUrlCache.get(meta.id);
  if (existingUrl) {
    URL.revokeObjectURL(existingUrl);
  }
  blobUrlCache.set(meta.id, URL.createObjectURL(blob));
  knownDownloadedIds.add(meta.id);

  const current = readMetaFallback().filter((item) => item.id !== meta.id);
  writeMetaFallback([meta, ...current]);
}

export async function deleteDownloadedTrack(trackId: string): Promise<void> {
  const cachedUrl = blobUrlCache.get(trackId);
  if (cachedUrl) {
    URL.revokeObjectURL(cachedUrl);
    blobUrlCache.delete(trackId);
  }
  knownDownloadedIds.delete(trackId);
  writeMetaFallback(readMetaFallback().filter((item) => item.id !== trackId));

  try {
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_META, STORE_AUDIO], 'readwrite');
      tx.objectStore(STORE_META).delete(trackId);
      tx.objectStore(STORE_AUDIO).delete(trackId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback metadata already removed
  }
}

export async function clearAllDownloadedTracks(): Promise<void> {
  for (const url of blobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  blobUrlCache.clear();
  knownDownloadedIds.clear();
  writeMetaFallback([]);

  try {
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_META, STORE_AUDIO], 'readwrite');
      tx.objectStore(STORE_META).clear();
      tx.objectStore(STORE_AUDIO).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IDB clear failure
  }
}

export function hasCachedOfflineAudio(trackId: string): boolean {
  return blobUrlCache.has(trackId) || knownDownloadedIds.has(trackId);
}

export function getCachedPlaybackUrlSync(trackId: string): string | null {
  return blobUrlCache.get(trackId) || null;
}

export async function getOrCreatePlaybackUrl(trackId: string): Promise<string | null> {
  const existing = blobUrlCache.get(trackId);
  if (existing) return existing;

  const blob = await getDownloadedBlob(trackId);
  if (!blob) return null;

  const nextUrl = URL.createObjectURL(blob);
  blobUrlCache.set(trackId, nextUrl);
  knownDownloadedIds.add(trackId);
  return nextUrl;
}

export function downloadedMetaToTrackItem(meta: DownloadedTrackMeta): TrackItem {
  return {
    id: meta.id,
    title: meta.title,
    artists: [{ name: meta.artist }],
    album: meta.albumName ? { name: meta.albumName } : undefined,
    duration: meta.duration,
    durationSeconds: meta.durationSeconds,
    thumbnail: meta.thumbnail,
    subtitle: `${meta.category.charAt(0).toUpperCase() + meta.category.slice(1)} · Offline Ready`,
    itemType: 'song',
    sourceProvider:
      meta.provider === 'audius'
        ? 'royalty-free'
        : meta.provider === 'youtube' || meta.provider === 'saavn'
          ? meta.provider
          : meta.provider,
    audioFormat: meta.format,
    mimeType: meta.mimeType,
    fileSizeBytes: meta.sizeBytes,
    isDownloadable: true,
    downloadEligible: true,
    licenseLabel: meta.licenseLabel,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
