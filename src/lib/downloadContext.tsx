import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ytMusicApi } from './api';
import {
  clearAllDownloadedTracks,
  deleteDownloadedTrack,
  downloadedMetaToTrackItem,
  getAllDownloadedMeta,
  getDownloadedBlob,
  getOrCreatePlaybackUrl,
  saveDownloadedTrack,
} from './downloadsDb';
import type {
  DownloadedTrackMeta,
  DownloadResolveResponse,
  TrackItem,
} from '../types/music';

export interface ActiveDownloadItem {
  trackId: string;
  title: string;
  status: 'checking' | 'downloading' | 'error';
  progress: number;
  receivedBytes: number;
  totalBytes: number | null;
  error?: string;
  track: TrackItem;
}

interface DownloadContextValue {
  downloadedTracks: DownloadedTrackMeta[];
  downloadedIds: Set<string>;
  totalStorageBytes: number;
  activeDownloads: Record<string, ActiveDownloadItem>;
  eligibilityMap: Record<string, DownloadResolveResponse>;
  requestEligibility: (track: TrackItem) => void;
  getEligibility: (trackId: string) => DownloadResolveResponse | null;
  startDownload: (track: TrackItem, saveToDevice?: boolean) => Promise<boolean>;
  downloadAll: (tracks: TrackItem[], saveToDevice?: boolean) => Promise<number>;
  cancelDownload: (trackId: string) => void;
  retryDownload: (trackId: string) => Promise<boolean>;
  removeDownload: (trackId: string) => Promise<void>;
  clearDownloads: () => Promise<void>;
  saveOfflineCopyToDevice: (trackId: string) => Promise<boolean>;
  toPlayableTrack: (meta: DownloadedTrackMeta) => TrackItem;
}

const DownloadContext = createContext<DownloadContextValue | null>(null);

const CHUNK_SIZE_BYTES = 1572864; // 1.5 MB sequential range chunks (Vercel safe)
const HTML_START_RE = /^\s*(<!doctype|<html|<head|<body|<\?xml|\{)/i;

function isDisallowedMime(mime: string | null): boolean {
  if (!mime) return false;
  const clean = mime.split(';')[0].trim().toLowerCase();
  return (
    clean.includes('text/html') ||
    clean.includes('application/xhtml') ||
    clean.includes('application/json') ||
    clean.includes('text/plain') ||
    clean.includes('application/xml') ||
    clean.includes('text/xml')
  );
}

async function isHtmlLikeBlob(blob: Blob): Promise<boolean> {
  try {
    const headText = await blob.slice(0, 256).text();
    return HTML_START_RE.test(headText);
  } catch {
    return false;
  }
}

function buildSanitizedFilename(title: string, artist: string, format: string): string {
  const base = `${title}${artist && artist !== 'Meloori Artist' ? ` - ${artist}` : ''}`
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96);
  const ext = format.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp3';
  return `${base || 'meloori-audio'}.${ext}`;
}

function triggerBrowserSave(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export function DownloadProvider({ children }: { children: ReactNode }) {
  const [downloadedTracks, setDownloadedTracks] = useState<DownloadedTrackMeta[]>([]);
  const [activeDownloads, setActiveDownloads] = useState<Record<string, ActiveDownloadItem>>({});
  const [eligibilityMap, setEligibilityMap] = useState<Record<string, DownloadResolveResponse>>({});

  const eligibilityRef = useRef<Record<string, DownloadResolveResponse>>({});
  eligibilityRef.current = eligibilityMap;

  const activeRef = useRef<Record<string, ActiveDownloadItem>>({});
  activeRef.current = activeDownloads;

  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const pendingQueueRef = useRef<Map<string, TrackItem>>(new Map());
  const checkingIdsRef = useRef<Set<string>>(new Set());
  const flushTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    getAllDownloadedMeta().then((list) => {
      if (!mounted) return;
      setDownloadedTracks(list);
      // Warm first few offline object URLs
      for (const item of list.slice(0, 12)) {
        void getOrCreatePlaybackUrl(item.id);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const downloadedIds = useMemo(
    () => new Set(downloadedTracks.map((t) => t.id)),
    [downloadedTracks]
  );

  const totalStorageBytes = useMemo(
    () => downloadedTracks.reduce((sum, item) => sum + (item.sizeBytes || 0), 0),
    [downloadedTracks]
  );

  const flushEligibilityQueue = useCallback(async () => {
    flushTimerRef.current = null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      pendingQueueRef.current.clear();
      return;
    }

    const batch = Array.from(pendingQueueRef.current.values());
    pendingQueueRef.current.clear();
    if (batch.length === 0) return;

    for (let i = 0; i < batch.length; i += 30) {
      const slice = batch.slice(i, i + 30);
      try {
        const res = await ytMusicApi.checkDownloadsBatch(slice);
        if (res?.results) {
          setEligibilityMap((prev) => ({ ...prev, ...res.results }));
        }
      } catch {
        // Leave unchecked on transient network failure so retry is possible later
      } finally {
        for (const item of slice) {
          checkingIdsRef.current.delete(item.id);
        }
      }
    }
  }, []);

  const requestEligibility = useCallback(
    (track: TrackItem) => {
      if (!track?.id) return;
      if (eligibilityRef.current[track.id] || checkingIdsRef.current.has(track.id)) {
        return;
      }

      checkingIdsRef.current.add(track.id);
      pendingQueueRef.current.set(track.id, track);
      if (flushTimerRef.current === null) {
        flushTimerRef.current = window.setTimeout(() => {
          void flushEligibilityQueue();
        }, 45);
      }
    },
    [flushEligibilityQueue]
  );

  const getEligibility = useCallback(
    (trackId: string) => eligibilityMap[trackId] || null,
    [eligibilityMap]
  );

  const startDownload = useCallback(
    async (track: TrackItem, saveToDevice = false): Promise<boolean> => {
      if (!track?.id) return false;
      const trackId = track.id;

      const existingActive = activeRef.current[trackId];
      if (existingActive && (existingActive.status === 'checking' || existingActive.status === 'downloading')) {
        return false;
      }

      const controller = new AbortController();
      abortControllersRef.current.set(trackId, controller);

      const updateActive = (patch: Partial<ActiveDownloadItem>) => {
        setActiveDownloads((prev) => {
          const current = prev[trackId] || {
            trackId,
            title: track.title,
            status: 'checking',
            progress: 0,
            receivedBytes: 0,
            totalBytes: null,
            track,
          };
          return { ...prev, [trackId]: { ...current, ...patch } };
        });
      };

      const clearActive = () => {
        abortControllersRef.current.delete(trackId);
        setActiveDownloads((prev) => {
          const copy = { ...prev };
          delete copy[trackId];
          return copy;
        });
      };

      updateActive({
        status: 'checking',
        progress: 0,
        receivedBytes: 0,
        totalBytes: track.fileSizeBytes ?? null,
        error: undefined,
        track,
      });

      try {
        let resolved = eligibilityRef.current[trackId];
        if (!resolved || !resolved.eligible) {
          resolved = await ytMusicApi.resolveDownload(track);
          setEligibilityMap((prev) => ({ ...prev, [trackId]: resolved }));
        }

        if (!resolved.eligible) {
          updateActive({
            status: 'error',
            progress: 0,
            error: resolved.reason || 'This track does not permit downloading.',
          });
          abortControllersRef.current.delete(trackId);
          return false;
        }

        const downloadUrl = ytMusicApi.buildDownloadFileUrl(track);
        const totalExpected = resolved.fileSizeBytes ?? null;
        updateActive({
          status: 'downloading',
          progress: 2,
          receivedBytes: 0,
          totalBytes: totalExpected,
        });

        const chunks: BlobPart[] = [];
        let receivedBytes = 0;
        let knownTotal: number | null = totalExpected;
        let finalMime = resolved.mimeType || 'audio/mpeg';

        const useChunkedRanges =
          Boolean(resolved.supportsRange) ||
          (knownTotal !== null && knownTotal > CHUNK_SIZE_BYTES);

        if (useChunkedRanges) {
          let offset = 0;
          let safetyLoops = 0;
          while (safetyLoops < 200) {
            safetyLoops++;
            const end =
              knownTotal !== null
                ? Math.min(offset + CHUNK_SIZE_BYTES - 1, knownTotal - 1)
                : offset + CHUNK_SIZE_BYTES - 1;

            const res = await fetch(downloadUrl, {
              headers: { Range: `bytes=${offset}-${end}` },
              signal: controller.signal,
            });

            if (!res.ok && res.status !== 206) {
              const errBody = await res.json().catch(() => ({}));
              throw new Error(errBody.error || `Download failed (HTTP ${res.status})`);
            }

            const ct = res.headers.get('content-type');
            if (isDisallowedMime(ct)) {
              throw new Error('Server returned a webpage instead of an audio file.');
            }
            if (ct && ct.split(';')[0].trim().startsWith('audio/')) {
              finalMime = ct.split(';')[0].trim();
            }

            const contentRange = res.headers.get('content-range');
            const totalMatch = contentRange ? /\/(\d+)$/.exec(contentRange) : null;
            if (totalMatch) {
              const parsedTotal = Number.parseInt(totalMatch[1], 10);
              if (Number.isFinite(parsedTotal) && parsedTotal > 0) {
                knownTotal = parsedTotal;
              }
            }

            const buf = await res.arrayBuffer();
            if (buf.byteLength === 0) break;

            if (offset === 0) {
              const firstSlice = new Blob([buf.slice(0, Math.min(256, buf.byteLength))]);
              if (await isHtmlLikeBlob(firstSlice)) {
                throw new Error('Downloaded payload is HTML/JSON instead of audio.');
              }
            }

            chunks.push(buf);
            receivedBytes += buf.byteLength;
            offset += buf.byteLength;

            const pct =
              knownTotal && knownTotal > 0
                ? Math.min(99, Math.round((receivedBytes / knownTotal) * 100))
                : Math.min(95, 10 + safetyLoops * 8);

            updateActive({
              status: 'downloading',
              progress: pct,
              receivedBytes,
              totalBytes: knownTotal,
            });

            if (res.status === 200) break;
            if (knownTotal !== null && receivedBytes >= knownTotal) break;
            if (buf.byteLength < CHUNK_SIZE_BYTES && res.status !== 206) break;
          }
        } else {
          const res = await fetch(downloadUrl, { signal: controller.signal });
          if (!res.ok && res.status !== 206) {
            const errBody = await res.json().catch(() => ({}));
            throw new Error(errBody.error || `Download failed (HTTP ${res.status})`);
          }

          const ct = res.headers.get('content-type');
          if (isDisallowedMime(ct)) {
            throw new Error('Server returned a webpage instead of an audio file.');
          }
          if (ct && ct.split(';')[0].trim().startsWith('audio/')) {
            finalMime = ct.split(';')[0].trim();
          }

          const lenHeader = Number.parseInt(res.headers.get('content-length') || '', 10);
          if (Number.isFinite(lenHeader) && lenHeader > 0) {
            knownTotal = lenHeader;
          }

          if (res.body) {
            const reader = res.body.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value && value.byteLength > 0) {
                chunks.push(value);
                receivedBytes += value.byteLength;
                const pct =
                  knownTotal && knownTotal > 0
                    ? Math.min(99, Math.round((receivedBytes / knownTotal) * 100))
                    : 55;
                updateActive({
                  status: 'downloading',
                  progress: pct,
                  receivedBytes,
                  totalBytes: knownTotal,
                });
              }
            }
          } else {
            const ab = await res.arrayBuffer();
            chunks.push(ab);
            receivedBytes = ab.byteLength;
          }
        }

        const audioBlob = new Blob(chunks, { type: finalMime });
        if (audioBlob.size < 1024 || (await isHtmlLikeBlob(audioBlob))) {
          throw new Error('Downloaded file was invalid or not an audio stream.');
        }

        const meta: DownloadedTrackMeta = {
          id: trackId,
          title: resolved.title || track.title,
          artist: resolved.artist || track.artists?.[0]?.name || 'Meloori Artist',
          albumName: track.album?.name,
          thumbnail: resolved.thumbnail || track.thumbnail || '',
          duration: resolved.duration || track.duration,
          durationSeconds: resolved.durationSeconds ?? track.durationSeconds,
          provider: resolved.provider,
          category: resolved.category,
          format: resolved.format || 'mp3',
          mimeType: finalMime,
          sizeBytes: audioBlob.size,
          licenseLabel: resolved.licenseLabel || 'Open Audio',
          downloadedAt: new Date().toISOString(),
        };

        await saveDownloadedTrack(meta, audioBlob);
        setDownloadedTracks((prev) => [meta, ...prev.filter((t) => t.id !== meta.id)]);

        if (saveToDevice) {
          triggerBrowserSave(
            audioBlob,
            buildSanitizedFilename(meta.title, meta.artist, meta.format)
          );
        }

        clearActive();
        return true;
      } catch (err) {
        abortControllersRef.current.delete(trackId);
        if (controller.signal.aborted) {
          clearActive();
          return false;
        }
        const message = err instanceof Error ? err.message : 'Download failed';
        updateActive({
          status: 'error',
          progress: 0,
          error: message,
        });
        return false;
      }
    },
    []
  );

  const cancelDownload = useCallback((trackId: string) => {
    const ctrl = abortControllersRef.current.get(trackId);
    if (ctrl) {
      ctrl.abort();
      abortControllersRef.current.delete(trackId);
    }
    setActiveDownloads((prev) => {
      const copy = { ...prev };
      delete copy[trackId];
      return copy;
    });
  }, []);

  const retryDownload = useCallback(
    async (trackId: string) => {
      const item = activeRef.current[trackId];
      if (!item) return false;
      return startDownload(item.track);
    },
    [startDownload]
  );

  const downloadAll = useCallback(
    async (tracks: TrackItem[], saveToDevice = false): Promise<number> => {
      let count = 0;
      for (const track of tracks) {
        if (!track?.id || downloadedIds.has(track.id)) continue;
        const elig = eligibilityRef.current[track.id];
        if (elig && !elig.eligible) continue;
        const ok = await startDownload(track, saveToDevice);
        if (ok) count++;
      }
      return count;
    },
    [downloadedIds, startDownload]
  );

  const removeDownload = useCallback(async (trackId: string) => {
    await deleteDownloadedTrack(trackId);
    setDownloadedTracks((prev) => prev.filter((item) => item.id !== trackId));
  }, []);

  const clearDownloads = useCallback(async () => {
    await clearAllDownloadedTracks();
    setDownloadedTracks([]);
  }, []);

  const saveOfflineCopyToDevice = useCallback(
    async (trackId: string): Promise<boolean> => {
      const meta = downloadedTracks.find((t) => t.id === trackId);
      const blob = await getDownloadedBlob(trackId);
      if (!meta || !blob) return false;
      triggerBrowserSave(blob, buildSanitizedFilename(meta.title, meta.artist, meta.format));
      return true;
    },
    [downloadedTracks]
  );

  const value = useMemo<DownloadContextValue>(
    () => ({
      downloadedTracks,
      downloadedIds,
      totalStorageBytes,
      activeDownloads,
      eligibilityMap,
      requestEligibility,
      getEligibility,
      startDownload,
      downloadAll,
      cancelDownload,
      retryDownload,
      removeDownload,
      clearDownloads,
      saveOfflineCopyToDevice,
      toPlayableTrack: downloadedMetaToTrackItem,
    }),
    [
      downloadedTracks,
      downloadedIds,
      totalStorageBytes,
      activeDownloads,
      eligibilityMap,
      requestEligibility,
      getEligibility,
      startDownload,
      downloadAll,
      cancelDownload,
      retryDownload,
      removeDownload,
      clearDownloads,
      saveOfflineCopyToDevice,
    ]
  );

  return <DownloadContext.Provider value={value}>{children}</DownloadContext.Provider>;
}

export function useDownloads() {
  const ctx = useContext(DownloadContext);
  if (!ctx) {
    throw new Error('useDownloads must be used inside DownloadProvider');
  }
  return ctx;
}
