import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  getCachedPlaybackUrlSync,
  getOrCreatePlaybackUrl,
  hasCachedOfflineAudio,
} from '../lib/downloadsDb';
import {
  registerMediaSessionHandlers,
  updateMediaSessionMetadata,
  updateMediaSessionPlaybackState,
  updateMediaSessionPositionState,
} from '../lib/mediaSession';
import type { TrackItem } from '../types/music';

export interface AudioEngineHandle {
  activateTrack: (videoId: string, startSeconds?: number, trackHint?: TrackItem | null) => void;
  setPlayState: (shouldPlay: boolean) => void;
  seekTo: (seconds: number, resumeIfPaused?: boolean) => void;
}

interface YouTubeAudioEngineProps {
  videoId: string | null;
  track: TrackItem | null;
  isPlaying: boolean;
  initialStartSeconds?: number;
  volume: number;
  muted: boolean;
  seekRequest: { seconds: number; nonce: number } | null;
  showVideoFrame: boolean;
  onCloseVideoFrame: () => void;
  onProgress: (currentTime: number, duration: number) => void;
  onPlaybackStateChange: (playing: boolean, buffering: boolean) => void;
  onEnded: () => void;
  onPlaybackError: (code: number) => void;
  onMediaPlayPause: (shouldPlay: boolean) => void;
  onMediaNext: () => void;
  onMediaPrev: () => void;
  onMediaSeekTo: (seconds: number) => void;
  trackTitle?: string;
}

function buildStreamUrl(videoId: string, trackHint?: TrackItem | null, refresh = false): string {
  const cachedBlobUrl = getCachedPlaybackUrlSync(videoId);
  if (cachedBlobUrl) {
    return cachedBlobUrl;
  }
  const directAudioUrl = trackHint?.audioUrl?.trim();
  if (directAudioUrl && /^https:\/\//i.test(directAudioUrl)) {
    return directAudioUrl;
  }
  const base = `/api/ytmusic/stream/${encodeURIComponent(videoId)}`;
  const params = new URLSearchParams();
  const title = trackHint?.title?.trim();
  const artist = trackHint?.artists
    ?.map((a) => a.name)
    .filter(Boolean)
    .join(', ')
    .trim();
  if (title) params.set('title', title.slice(0, 160));
  if (artist) params.set('artist', artist.slice(0, 100));
  if (refresh) params.set('refresh', '1');
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export const YouTubeAudioEngine = memo(
  forwardRef<AudioEngineHandle, YouTubeAudioEngineProps>(function YouTubeAudioEngine(
    {
      videoId,
      track,
      isPlaying,
      initialStartSeconds = 0,
      volume,
      muted,
      seekRequest,
      showVideoFrame,
      onCloseVideoFrame,
      onProgress,
      onPlaybackStateChange,
      onEnded,
      onPlaybackError,
      onMediaPlayPause,
      onMediaNext,
      onMediaPrev,
      onMediaSeekTo,
      trackTitle,
    },
    ref
  ) {
    const audioRef = useRef<HTMLAudioElement>(null);
    const iframeRef = useRef<HTMLIFrameElement>(null);

    const html5FailedUntilRef = useRef<Map<string, number>>(new Map());
    const html5RetryIdsRef = useRef<Set<string>>(new Set());
    const stalledRecoveryTimerRef = useRef<number | null>(null);
    const activeVideoIdRef = useRef<string | null>(videoId);
    const activeTrackHintRef = useRef<TrackItem | null>(track);
    const loadedAudioVideoIdRef = useRef<string | null>(null);
    const intentionalAudioPauseRef = useRef(false);
    const switchingSrcRef = useRef(false);
    const pendingSeekRef = useRef<number | null>(initialStartSeconds > 0 ? initialStartSeconds : null);
    const lastAudioTimeRef = useRef(initialStartSeconds > 0 ? initialStartSeconds : 0);
    const lastIframeTimeRef = useRef(initialStartSeconds > 0 ? initialStartSeconds : 0);
    const lastIframeDurationRef = useRef(0);
    const lastPositionSyncAtRef = useRef(0);
    const prevShowVideoRef = useRef(showVideoFrame);

    const playerReadyRef = useRef(false);
    const playerStateRef = useRef<number>(-1);
    const iframeStartSecondsRef = useRef<number>(Math.max(0, Math.floor(initialStartSeconds)));
    const initialAutoplayRef = useRef<number>(isPlaying ? 1 : 0);

    const isHtml5TemporarilyBlocked = useCallback((id: string): boolean => {
      const until = html5FailedUntilRef.current.get(id);
      if (!until) return false;
      if (Date.now() > until) {
        html5FailedUntilRef.current.delete(id);
        return false;
      }
      return true;
    }, []);

    const isDirectNonYouTubeTrack = useCallback((id: string | null, hint?: TrackItem | null): boolean => {
      if (!id) return false;
      return (
        hasCachedOfflineAudio(id) ||
        id.startsWith('ia_') ||
        id.startsWith('cc_') ||
        id.startsWith('aud_') ||
        id.startsWith('pod_') ||
        Boolean(hint?.audioUrl)
      );
    }, []);

    const shouldPreferIframe = (id: string | null, videoOpen: boolean, hint?: TrackItem | null): boolean => {
      if (!id) return false;
      if (isDirectNonYouTubeTrack(id, hint)) return false;
      return videoOpen || isHtml5TemporarilyBlocked(id);
    };

    const [engineMode, setEngineMode] = useState<'html5' | 'iframe'>(() =>
      shouldPreferIframe(videoId, showVideoFrame, track) ? 'iframe' : 'html5'
    );
    const engineModeRef = useRef<'html5' | 'iframe'>(engineMode);
    engineModeRef.current = engineMode;

    const ensureAudioSessionPlayback = useCallback(() => {
      if (typeof navigator === 'undefined') return;
      try {
        const navWithAudio = navigator as unknown as {
          audioSession?: { type?: string };
        };
        if (navWithAudio.audioSession && navWithAudio.audioSession.type !== 'playback') {
          navWithAudio.audioSession.type = 'playback';
        }
      } catch {
        // Ignore on browsers without navigator.audioSession
      }
    }, []);

    const clearStalledRecovery = useCallback(() => {
      if (stalledRecoveryTimerRef.current !== null) {
        window.clearTimeout(stalledRecoveryTimerRef.current);
        stalledRecoveryTimerRef.current = null;
      }
    }, []);

    const callbacksRef = useRef({
      onProgress,
      onPlaybackStateChange,
      onEnded,
      onPlaybackError,
      onMediaPlayPause,
      onMediaNext,
      onMediaPrev,
      onMediaSeekTo,
    });
    callbacksRef.current = {
      onProgress,
      onPlaybackStateChange,
      onEnded,
      onPlaybackError,
      onMediaPlayPause,
      onMediaNext,
      onMediaPrev,
      onMediaSeekTo,
    };

    const desiredRef = useRef({ isPlaying, volume, muted, showVideoFrame, track });
    desiredRef.current = { isPlaying, volume, muted, showVideoFrame, track };

    const syncMediaPosition = useCallback((positionSec: number, durationSec: number, rate = 1) => {
      const effectiveDuration =
        durationSec > 0
          ? durationSec
          : desiredRef.current.track?.durationSeconds || 0;
      if (effectiveDuration > 0) {
        updateMediaSessionPositionState(effectiveDuration, positionSec, rate);
      }
    }, []);

    const sendCommand = useCallback((func: string, args: unknown[] = []) => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      try {
        win.postMessage(
          JSON.stringify({
            event: 'command',
            func,
            args,
          }),
          '*'
        );
      } catch {
        // Ignore cross-origin postMessage errors during frame transitions
      }
    }, []);

    // Imperative controller for synchronous user-gesture playback (iOS Safari / Android Chrome)
    const startHtml5Track = useCallback(
      (nextId: string, startSeconds = 0, trackHint?: TrackItem | null) => {
        const audio = audioRef.current;
        if (!audio || !nextId) return;
        const resolvedHint = trackHint || activeTrackHintRef.current || desiredRef.current.track;
        if (
          !isDirectNonYouTubeTrack(nextId, resolvedHint) &&
          (desiredRef.current.showVideoFrame || isHtml5TemporarilyBlocked(nextId))
        ) {
          return;
        }

        ensureAudioSessionPlayback();
        clearStalledRecovery();
        if (playerReadyRef.current) {
          sendCommand('pauseVideo');
        }
        activeVideoIdRef.current = nextId;
        if (resolvedHint && resolvedHint.id === nextId) {
          activeTrackHintRef.current = resolvedHint;
        }
        engineModeRef.current = 'html5';
        setEngineMode('html5');

        if (loadedAudioVideoIdRef.current !== nextId) {
          // Do not call audio.pause() or audio.load() before assigning audio.src:
          // pausing between tracks releases OS Audio Focus / MediaSession while backgrounded.
          // Flag switchingSrcRef so the browser's resource-selection pause event does not drop isPlaying.
          switchingSrcRef.current = true;
          html5RetryIdsRef.current.delete(nextId);
          loadedAudioVideoIdRef.current = nextId;
          lastAudioTimeRef.current = startSeconds > 0 ? startSeconds : 0;
          pendingSeekRef.current = startSeconds > 0 ? startSeconds : null;
          audio.volume = Math.max(0, Math.min(1, desiredRef.current.volume / 100));
          audio.muted = desiredRef.current.muted;
          const syncBlob = getCachedPlaybackUrlSync(nextId);
          if (syncBlob) {
            audio.src = syncBlob;
          } else if (hasCachedOfflineAudio(nextId)) {
            audio.src = buildStreamUrl(nextId, resolvedHint);
            void getOrCreatePlaybackUrl(nextId).then((blobUrl) => {
              if (!blobUrl || activeVideoIdRef.current !== nextId || !audioRef.current) return;
              if (audioRef.current.src !== blobUrl) {
                const pos = audioRef.current.currentTime || 0;
                audioRef.current.src = blobUrl;
                if (pos > 0) pendingSeekRef.current = pos;
                if (desiredRef.current.isPlaying) {
                  void audioRef.current.play().catch(() => {});
                }
              }
            });
          } else {
            audio.src = buildStreamUrl(nextId, resolvedHint);
          }
        } else if (startSeconds > 0 && audio.readyState >= 1) {
          audio.currentTime = startSeconds;
        }

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err: unknown) => {
            if (activeVideoIdRef.current !== nextId || engineModeRef.current !== 'html5') return;
            const name = err instanceof Error ? err.name : '';
            if (name === 'AbortError') return;
            if (name === 'NotAllowedError') {
              callbacksRef.current.onPlaybackStateChange(false, false);
              updateMediaSessionPlaybackState('paused');
            }
          });
        }
      },
      [clearStalledRecovery, ensureAudioSessionPlayback, isDirectNonYouTubeTrack, isHtml5TemporarilyBlocked, sendCommand]
    );

    const registerListener = useCallback(() => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      try {
        win.postMessage(
          JSON.stringify({
            event: 'listening',
            id: 1,
            channel: 'widget',
          }),
          '*'
        );
      } catch {
        // Ignore
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        activateTrack: (nextVideoId: string, startSeconds = 0, trackHint?: TrackItem | null) => {
          if (!nextVideoId) return;
          if (trackHint && trackHint.id === nextVideoId) {
            activeTrackHintRef.current = trackHint;
          }
          initialAutoplayRef.current = 1;
          if (shouldPreferIframe(nextVideoId, desiredRef.current.showVideoFrame, trackHint)) {
            if (audioRef.current && loadedAudioVideoIdRef.current) {
              intentionalAudioPauseRef.current = true;
              audioRef.current.pause();
              audioRef.current.removeAttribute('src');
              audioRef.current.load();
              loadedAudioVideoIdRef.current = null;
            }
            activeVideoIdRef.current = nextVideoId;
            playerReadyRef.current = false;
            playerStateRef.current = -1;
            lastAudioTimeRef.current = 0;
            lastIframeTimeRef.current = Math.max(0, startSeconds);
            iframeStartSecondsRef.current = Math.max(0, Math.floor(startSeconds));
            engineModeRef.current = 'iframe';
            setEngineMode('iframe');
            return;
          }
          startHtml5Track(nextVideoId, startSeconds, trackHint);
        },
        setPlayState: (shouldPlay: boolean) => {
          const currentId = activeVideoIdRef.current;
          if (!currentId) return;
          if (engineModeRef.current === 'html5' && audioRef.current) {
            const audio = audioRef.current;
            if (shouldPlay) {
              ensureAudioSessionPlayback();
              if (playerReadyRef.current) {
                sendCommand('pauseVideo');
              }
              if (loadedAudioVideoIdRef.current !== currentId) {
                startHtml5Track(
                  currentId,
                  lastAudioTimeRef.current,
                  activeTrackHintRef.current || desiredRef.current.track
                );
                return;
              }
              const p = audio.play();
              if (p && typeof p.catch === 'function') {
                p.catch((err: unknown) => {
                  const name = err instanceof Error ? err.name : '';
                  if (name === 'NotAllowedError') {
                    callbacksRef.current.onPlaybackStateChange(false, false);
                    updateMediaSessionPlaybackState('paused');
                  }
                });
              }
            } else {
              switchingSrcRef.current = false;
              audio.pause();
            }
            return;
          }
          if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand(shouldPlay ? 'playVideo' : 'pauseVideo');
          }
        },
        seekTo: (seconds: number, resumeIfPaused = false) => {
          const clamped = Math.max(0, seconds);
          if (engineModeRef.current === 'html5' && audioRef.current) {
            const audio = audioRef.current;
            lastAudioTimeRef.current = clamped;
            if (audio.readyState >= 1) {
              const dur = Number.isFinite(audio.duration) ? audio.duration : clamped;
              audio.currentTime = Math.min(clamped, dur || clamped);
              syncMediaPosition(audio.currentTime, dur);
            } else {
              pendingSeekRef.current = clamped;
            }
            if (resumeIfPaused && audio.paused) {
              void audio.play().catch(() => {
                // Handled by playback state listeners
              });
            }
            return;
          }
          if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            lastIframeTimeRef.current = clamped;
            sendCommand('seekTo', [clamped, true]);
            if (resumeIfPaused) {
              sendCommand('playVideo');
            }
            syncMediaPosition(clamped, lastIframeDurationRef.current);
          }
        },
      }),
      [startHtml5Track, sendCommand, syncMediaPosition]
    );

    useEffect(() => {
      ensureAudioSessionPlayback();
      return () => {
        clearStalledRecovery();
      };
    }, [clearStalledRecovery, ensureAudioSessionPlayback]);

    // Media Session metadata sync (updates only when track metadata changes)
    useEffect(() => {
      updateMediaSessionMetadata(track);
    }, [track]);

    // Media Session playbackState sync
    useEffect(() => {
      if (!videoId) {
        updateMediaSessionPlaybackState('none');
        return;
      }
      updateMediaSessionPlaybackState(isPlaying ? 'playing' : 'paused');
    }, [videoId, isPlaying]);

    // Register Media Session lock-screen controls once and keep active across navigation
    useEffect(() => {
      return registerMediaSessionHandlers({
        onPlay: () => {
          if (engineModeRef.current === 'html5' && audioRef.current) {
            if (loadedAudioVideoIdRef.current) {
              void audioRef.current.play().catch(() => {});
            } else if (activeVideoIdRef.current) {
              startHtml5Track(
                activeVideoIdRef.current,
                lastAudioTimeRef.current,
                activeTrackHintRef.current || desiredRef.current.track
              );
            }
          } else if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand('playVideo');
          }
          callbacksRef.current.onMediaPlayPause(true);
        },
        onPause: () => {
          if (engineModeRef.current === 'html5' && audioRef.current) {
            switchingSrcRef.current = false;
            audioRef.current.pause();
          } else if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand('pauseVideo');
          }
          callbacksRef.current.onMediaPlayPause(false);
        },
        onNext: () => {
          callbacksRef.current.onMediaNext();
        },
        onPrev: () => {
          callbacksRef.current.onMediaPrev();
        },
        onSeekTo: (seconds) => {
          if (engineModeRef.current === 'html5' && audioRef.current) {
            const audio = audioRef.current;
            if (audio.readyState >= 1) {
              audio.currentTime = seconds;
              syncMediaPosition(seconds, audio.duration);
            } else {
              pendingSeekRef.current = seconds;
            }
          } else if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand('seekTo', [seconds, true]);
            syncMediaPosition(seconds, lastIframeDurationRef.current);
          }
          callbacksRef.current.onMediaSeekTo(seconds);
        },
        onSeekBy: (offset) => {
          const cur =
            engineModeRef.current === 'html5'
              ? audioRef.current?.currentTime ?? lastAudioTimeRef.current
              : lastIframeTimeRef.current;
          const nextTime = Math.max(0, cur + offset);
          if (engineModeRef.current === 'html5' && audioRef.current) {
            const audio = audioRef.current;
            if (audio.readyState >= 1) {
              audio.currentTime = nextTime;
              syncMediaPosition(nextTime, audio.duration);
            } else {
              pendingSeekRef.current = nextTime;
            }
          } else if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand('seekTo', [nextTime, true]);
            syncMediaPosition(nextTime, lastIframeDurationRef.current);
          }
          callbacksRef.current.onMediaSeekTo(nextTime);
        },
      });
    }, [sendCommand, syncMediaPosition]);

    // Sync videoId and showVideoFrame transitions cleanly without reloading unchanged audio
    useEffect(() => {
      const prevShowVideo = prevShowVideoRef.current;
      prevShowVideoRef.current = showVideoFrame;

      if (!videoId) {
        clearStalledRecovery();
        activeVideoIdRef.current = null;
        if (loadedAudioVideoIdRef.current && audioRef.current) {
          intentionalAudioPauseRef.current = true;
          audioRef.current.pause();
          audioRef.current.removeAttribute('src');
          audioRef.current.load();
          loadedAudioVideoIdRef.current = null;
        }
        playerReadyRef.current = false;
        playerStateRef.current = -1;
        lastAudioTimeRef.current = 0;
        lastIframeTimeRef.current = 0;
        return;
      }

      const currentHint =
        desiredRef.current.track?.id === videoId ? desiredRef.current.track : activeTrackHintRef.current;
      if (currentHint) {
        activeTrackHintRef.current = currentHint;
      }

      const trackChanged = activeVideoIdRef.current !== videoId;
      const initialLoadUnmountedAudio =
        loadedAudioVideoIdRef.current !== videoId &&
        engineModeRef.current === 'html5' &&
        !showVideoFrame &&
        desiredRef.current.isPlaying;

      if (trackChanged || initialLoadUnmountedAudio) {
        clearStalledRecovery();
        activeVideoIdRef.current = videoId;
        html5RetryIdsRef.current.delete(videoId);
        playerReadyRef.current = false;
        playerStateRef.current = -1;
        const preserveInitialSeek = !trackChanged && pendingSeekRef.current !== null && pendingSeekRef.current > 0;
        if (!preserveInitialSeek) {
          lastAudioTimeRef.current = 0;
          lastIframeTimeRef.current = 0;
          iframeStartSecondsRef.current = 0;
          pendingSeekRef.current = null;
        }
        lastIframeDurationRef.current = 0;
        initialAutoplayRef.current = desiredRef.current.isPlaying ? 1 : 0;

        const nextMode = shouldPreferIframe(videoId, showVideoFrame, currentHint) ? 'iframe' : 'html5';
        engineModeRef.current = nextMode;
        setEngineMode(nextMode);

        if (nextMode === 'html5') {
          ensureAudioSessionPlayback();
          // Defer setting audio.src until user actually presses Play if restored in paused state
          if (desiredRef.current.isPlaying && loadedAudioVideoIdRef.current !== videoId && audioRef.current) {
            // Keep existing audio session continuous across track switches in background
            switchingSrcRef.current = true;
            loadedAudioVideoIdRef.current = videoId;
            audioRef.current.volume = Math.max(0, Math.min(1, desiredRef.current.volume / 100));
            audioRef.current.muted = desiredRef.current.muted;
            const syncBlob = getCachedPlaybackUrlSync(videoId);
            if (syncBlob) {
              audioRef.current.src = syncBlob;
            } else if (hasCachedOfflineAudio(videoId)) {
              audioRef.current.src = buildStreamUrl(videoId, currentHint);
              void getOrCreatePlaybackUrl(videoId).then((blobUrl) => {
                if (!blobUrl || activeVideoIdRef.current !== videoId || !audioRef.current) return;
                if (audioRef.current.src !== blobUrl) {
                  audioRef.current.src = blobUrl;
                  if (desiredRef.current.isPlaying) {
                    void audioRef.current.play().catch(() => {});
                  }
                }
              });
            } else {
              audioRef.current.src = buildStreamUrl(videoId, currentHint);
            }
            void audioRef.current.play().catch((err: unknown) => {
              const name = err instanceof Error ? err.name : '';
              if (name === 'AbortError') return;
              if (name === 'NotAllowedError') {
                callbacksRef.current.onPlaybackStateChange(false, false);
                updateMediaSessionPlaybackState('paused');
              }
            });
          } else if (trackChanged && !desiredRef.current.isPlaying && audioRef.current && loadedAudioVideoIdRef.current) {
            intentionalAudioPauseRef.current = true;
            audioRef.current.pause();
            audioRef.current.removeAttribute('src');
            loadedAudioVideoIdRef.current = null;
          }
        } else if (audioRef.current && loadedAudioVideoIdRef.current) {
          intentionalAudioPauseRef.current = true;
          audioRef.current.pause();
          loadedAudioVideoIdRef.current = null;
        }
        return;
      }

      // Same track, user toggled video frame on/off
      if (showVideoFrame !== prevShowVideo) {
        if (showVideoFrame && !isDirectNonYouTubeTrack(videoId, currentHint)) {
          clearStalledRecovery();
          const cur = Math.floor(audioRef.current?.currentTime || lastAudioTimeRef.current || 0);
          iframeStartSecondsRef.current = cur;
          initialAutoplayRef.current = desiredRef.current.isPlaying ? 1 : 0;
          if (audioRef.current && !audioRef.current.paused) {
            intentionalAudioPauseRef.current = true;
            audioRef.current.pause();
          }
          playerReadyRef.current = false;
          playerStateRef.current = -1;
          engineModeRef.current = 'iframe';
          setEngineMode('iframe');
        } else if (!isHtml5TemporarilyBlocked(videoId)) {
          const resumeAt = Math.max(0, lastIframeTimeRef.current || lastAudioTimeRef.current || 0);
          if (playerReadyRef.current) {
            sendCommand('pauseVideo');
          }
          engineModeRef.current = 'html5';
          setEngineMode('html5');
          const audio = audioRef.current;
          if (audio && desiredRef.current.isPlaying) {
            if (loadedAudioVideoIdRef.current !== videoId) {
              startHtml5Track(videoId, resumeAt, currentHint);
            } else {
              if (resumeAt > 0 && audio.readyState >= 1) {
                audio.currentTime = resumeAt;
              } else if (resumeAt > 0) {
                pendingSeekRef.current = resumeAt;
              }
              void audio.play().catch(() => {});
            }
          }
        }
      }
    }, [videoId, showVideoFrame, startHtml5Track, sendCommand, clearStalledRecovery, ensureAudioSessionPlayback, isHtml5TemporarilyBlocked, isDirectNonYouTubeTrack]);

    // Sync play / pause when state updates outside direct gesture
    useEffect(() => {
      if (!videoId) return;
      if (engineMode === 'html5' && audioRef.current && loadedAudioVideoIdRef.current === videoId) {
        const audio = audioRef.current;
        if (isPlaying && audio.paused) {
          const p = audio.play();
          if (p && typeof p.catch === 'function') {
            p.catch((err: unknown) => {
              const name = err instanceof Error ? err.name : '';
              if (name === 'NotAllowedError') {
                callbacksRef.current.onPlaybackStateChange(false, false);
                updateMediaSessionPlaybackState('paused');
              }
            });
          }
        } else if (!isPlaying && !audio.paused) {
          audio.pause();
        }
        return;
      }

      if (engineMode === 'iframe' && playerReadyRef.current) {
        if (isPlaying && playerStateRef.current !== 1 && playerStateRef.current !== 3) {
          sendCommand('playVideo');
        } else if (!isPlaying && (playerStateRef.current === 1 || playerStateRef.current === 3)) {
          sendCommand('pauseVideo');
        }
      }
    }, [isPlaying, videoId, engineMode, sendCommand]);

    // Sync volume & mute across whichever engine is active
    useEffect(() => {
      if (audioRef.current) {
        audioRef.current.volume = Math.max(0, Math.min(1, volume / 100));
        audioRef.current.muted = muted;
      }
      if (videoId && engineMode === 'iframe' && playerReadyRef.current) {
        sendCommand('setVolume', [volume]);
        sendCommand(muted ? 'mute' : 'unMute');
      }
    }, [volume, muted, videoId, engineMode, sendCommand]);

    // Sync seek requests
    useEffect(() => {
      if (!videoId || !seekRequest) return;
      const target = Math.max(0, seekRequest.seconds);
      if (engineMode === 'html5' && audioRef.current) {
        const audio = audioRef.current;
        lastAudioTimeRef.current = target;
        if (audio.readyState >= 1) {
          if (Math.abs(audio.currentTime - target) > 0.35) {
            audio.currentTime = target;
          }
          syncMediaPosition(target, audio.duration);
        } else {
          pendingSeekRef.current = target;
        }
        return;
      }
      if (engineMode === 'iframe') {
        lastIframeTimeRef.current = target;
        sendCommand('seekTo', [target, true]);
        syncMediaPosition(target, lastIframeDurationRef.current);
      }
    }, [seekRequest, videoId, engineMode, sendCommand, syncMediaPosition]);

    // Preserve clock and OS media notification sync when returning from background / screen lock
    useEffect(() => {
      const handleVisibilityOrPageShow = () => {
        if (document.visibilityState !== 'visible') return;
        if (engineModeRef.current === 'html5' && audioRef.current && loadedAudioVideoIdRef.current) {
          const audio = audioRef.current;
          const dur =
            Number.isFinite(audio.duration) && audio.duration > 0
              ? audio.duration
              : desiredRef.current.track?.durationSeconds || 0;
          const cur = audio.currentTime || 0;
          lastAudioTimeRef.current = cur;
          callbacksRef.current.onProgress(cur, dur);
          const actuallyPlaying = !audio.paused && !audio.ended;
          updateMediaSessionPlaybackState(actuallyPlaying ? 'playing' : 'paused');
          syncMediaPosition(cur, dur, audio.playbackRate || 1);
          if (actuallyPlaying !== desiredRef.current.isPlaying) {
            callbacksRef.current.onPlaybackStateChange(actuallyPlaying, false);
          }
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityOrPageShow);
      window.addEventListener('pageshow', handleVisibilityOrPageShow);
      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityOrPageShow);
        window.removeEventListener('pageshow', handleVisibilityOrPageShow);
      };
    }, [syncMediaPosition]);

    // Listen for YouTube embed postMessage events (used in video mode or iframe fallback)
    useEffect(() => {
      const handleMessage = (event: MessageEvent) => {
        if (
          typeof event.origin !== 'string' ||
          (!event.origin.includes('youtube.com') && !event.origin.includes('youtube-nocookie.com'))
        ) {
          return;
        }
        if (engineModeRef.current !== 'iframe') return;

        let data: Record<string, unknown> | null = null;
        if (typeof event.data === 'string') {
          try {
            data = JSON.parse(event.data) as Record<string, unknown>;
          } catch {
            return;
          }
        } else if (event.data && typeof event.data === 'object') {
          data = event.data as Record<string, unknown>;
        }

        if (!data) return;

        const eventName = data.event;

        if (eventName === 'onReady') {
          playerReadyRef.current = true;
          sendCommand('setVolume', [desiredRef.current.volume]);
          sendCommand(desiredRef.current.muted ? 'mute' : 'unMute');
          if (desiredRef.current.isPlaying) {
            sendCommand('playVideo');
          }
        } else if (eventName === 'infoDelivery' && data.info && typeof data.info === 'object') {
          const info = data.info as Record<string, unknown>;

          if (typeof info.currentTime === 'number' || typeof info.duration === 'number') {
            const cur = typeof info.currentTime === 'number' ? info.currentTime : lastIframeTimeRef.current;
            const dur = typeof info.duration === 'number' ? info.duration : lastIframeDurationRef.current;
            lastIframeTimeRef.current = cur;
            if (dur > 0) lastIframeDurationRef.current = dur;
            callbacksRef.current.onProgress(cur, dur);

            const now = Date.now();
            if (now - lastPositionSyncAtRef.current >= 1000) {
              lastPositionSyncAtRef.current = now;
              syncMediaPosition(cur, dur);
            }
          }

          if (typeof info.playerState === 'number') {
            const state = info.playerState;
            if (state !== playerStateRef.current) {
              playerStateRef.current = state;
              if (state === 0) {
                callbacksRef.current.onPlaybackStateChange(false, false);
                callbacksRef.current.onEnded();
              } else if (state === 1) {
                callbacksRef.current.onPlaybackStateChange(true, false);
                syncMediaPosition(lastIframeTimeRef.current, lastIframeDurationRef.current);
              } else if (state === 2) {
                callbacksRef.current.onPlaybackStateChange(false, false);
                syncMediaPosition(lastIframeTimeRef.current, lastIframeDurationRef.current);
              } else if (state === 3) {
                callbacksRef.current.onPlaybackStateChange(desiredRef.current.isPlaying, true);
              }
            }
          }
        } else if (eventName === 'onStateChange' && typeof data.info === 'number') {
          const state = data.info;
          playerStateRef.current = state;
          if (state === 0) {
            callbacksRef.current.onPlaybackStateChange(false, false);
            callbacksRef.current.onEnded();
          } else if (state === 1) {
            callbacksRef.current.onPlaybackStateChange(true, false);
            syncMediaPosition(lastIframeTimeRef.current, lastIframeDurationRef.current);
          } else if (state === 2) {
            callbacksRef.current.onPlaybackStateChange(false, false);
            syncMediaPosition(lastIframeTimeRef.current, lastIframeDurationRef.current);
          } else if (state === 3) {
            callbacksRef.current.onPlaybackStateChange(desiredRef.current.isPlaying, true);
          }
        } else if (eventName === 'onError' && typeof data.info === 'number') {
          callbacksRef.current.onPlaybackError(data.info);
        }
      };

      window.addEventListener('message', handleMessage);
      return () => window.removeEventListener('message', handleMessage);
    }, [sendCommand, syncMediaPosition]);

    // Periodically ensure widget handshake when iframe engine is mounted
    useEffect(() => {
      if (!videoId || engineMode !== 'iframe') return;
      const id = window.setInterval(() => {
        if (!playerReadyRef.current) {
          registerListener();
        }
      }, 450);
      return () => window.clearInterval(id);
    }, [videoId, engineMode, registerListener]);

    const showIframe = Boolean(
      videoId &&
        !isDirectNonYouTubeTrack(videoId, track) &&
        (showVideoFrame || engineMode === 'iframe')
    );
    const startParam = iframeStartSecondsRef.current > 0 ? `&start=${iframeStartSecondsRef.current}` : '';
    const originParam =
      typeof window !== 'undefined' && window.location.origin
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : '';
    const embedSrc =
      videoId && !isDirectNonYouTubeTrack(videoId, track)
        ? `https://www.youtube.com/embed/${encodeURIComponent(
            videoId
          )}?enablejsapi=1&autoplay=${initialAutoplayRef.current}&controls=1&rel=0&playsinline=1&modestbranding=1${startParam}${originParam}`
        : '';

    return (
      <>
        {/* Single persistent HTML5 <audio> element kept alive across all route navigation */}
        <audio
          ref={audioRef}
          preload={isPlaying ? 'auto' : 'metadata'}
          playsInline
          webkit-playsinline="true"
          x-webkit-airplay="allow"
          aria-hidden="true"
          className="sr-only"
          onLoadStart={() => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            callbacksRef.current.onPlaybackStateChange(desiredRef.current.isPlaying, true);
          }}
          onLoadedMetadata={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            audio.volume = Math.max(0, Math.min(1, desiredRef.current.volume / 100));
            audio.muted = desiredRef.current.muted;

            if (pendingSeekRef.current !== null && pendingSeekRef.current > 0) {
              const target = pendingSeekRef.current;
              pendingSeekRef.current = null;
              if (Number.isFinite(audio.duration) && audio.duration > 0) {
                audio.currentTime = Math.min(target, audio.duration);
              } else {
                audio.currentTime = target;
              }
            }

            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            callbacksRef.current.onProgress(audio.currentTime || 0, dur);
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);

            if (desiredRef.current.isPlaying && audio.paused) {
              void audio.play().catch((err: unknown) => {
                const name = err instanceof Error ? err.name : '';
                if (name === 'NotAllowedError') {
                  callbacksRef.current.onPlaybackStateChange(false, false);
                  updateMediaSessionPlaybackState('paused');
                }
              });
            }
          }}
          onDurationChange={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);
          }}
          onCanPlay={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            if (!audio.paused) {
              switchingSrcRef.current = false;
              callbacksRef.current.onPlaybackStateChange(true, false);
            }
          }}
          onPlaying={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            clearStalledRecovery();
            intentionalAudioPauseRef.current = false;
            switchingSrcRef.current = false;
            html5RetryIdsRef.current.delete(activeVideoIdRef.current);
            const audio = e.currentTarget;
            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            lastAudioTimeRef.current = audio.currentTime || 0;
            callbacksRef.current.onPlaybackStateChange(true, false);
            updateMediaSessionMetadata(desiredRef.current.track);
            updateMediaSessionPlaybackState('playing');
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);
          }}
          onWaiting={() => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            callbacksRef.current.onPlaybackStateChange(desiredRef.current.isPlaying, true);
          }}
          onStalled={() => {
            const currentId = activeVideoIdRef.current;
            if (engineModeRef.current !== 'html5' || !currentId) return;
            if (desiredRef.current.isPlaying) {
              callbacksRef.current.onPlaybackStateChange(true, true);
              clearStalledRecovery();
              stalledRecoveryTimerRef.current = window.setTimeout(() => {
                const audio = audioRef.current;
                if (
                  !audio ||
                  engineModeRef.current !== 'html5' ||
                  activeVideoIdRef.current !== currentId ||
                  !desiredRef.current.isPlaying
                ) {
                  return;
                }
                if (audio.readyState < 3) {
                  const resumeAt = Math.floor(audio.currentTime || lastAudioTimeRef.current || 0);
                  switchingSrcRef.current = true;
                  if (resumeAt > 0) {
                    pendingSeekRef.current = resumeAt;
                    lastAudioTimeRef.current = resumeAt;
                  }
                  audio.src = buildStreamUrl(currentId, desiredRef.current.track, true);
                  void audio.play().catch(() => {});
                }
              }, 6000);
            }
          }}
          onTimeUpdate={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            clearStalledRecovery();
            const audio = e.currentTarget;
            const cur = audio.currentTime || 0;
            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            lastAudioTimeRef.current = cur;
            callbacksRef.current.onProgress(cur, dur);

            const now = Date.now();
            if (now - lastPositionSyncAtRef.current >= 1000) {
              lastPositionSyncAtRef.current = now;
              syncMediaPosition(cur, dur, audio.playbackRate || 1);
            }
          }}
          onSeeked={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);
          }}
          onPause={(e) => {
            clearStalledRecovery();
            if (intentionalAudioPauseRef.current) {
              intentionalAudioPauseRef.current = false;
              return;
            }
            if (switchingSrcRef.current) {
              return;
            }
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            if (audio.ended) return;
            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            callbacksRef.current.onPlaybackStateChange(false, false);
            updateMediaSessionPlaybackState('paused');
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);
          }}
          onEnded={() => {
            clearStalledRecovery();
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            // Advance straight to next track without flickering MediaSession to 'paused'
            callbacksRef.current.onEnded();
          }}
          onError={(e) => {
            clearStalledRecovery();
            const currentId = activeVideoIdRef.current;
            const audio = e.currentTarget;
            if (!currentId || engineModeRef.current !== 'html5' || !audio.getAttribute('src')) {
              return;
            }
            if (!desiredRef.current.isPlaying) {
              return;
            }

            const activeHint =
              desiredRef.current.track?.id === currentId
                ? desiredRef.current.track
                : activeTrackHintRef.current;
            const resumeSec = Math.floor(
              audio.currentTime > 1
                ? audio.currentTime
                : pendingSeekRef.current || lastAudioTimeRef.current || 0
            );

            // Retry once with upstream stream cache refresh ONLY if playback had already started
            if (resumeSec > 1 && !html5RetryIdsRef.current.has(currentId)) {
              switchingSrcRef.current = true;
              html5RetryIdsRef.current.add(currentId);
              pendingSeekRef.current = resumeSec;
              lastAudioTimeRef.current = resumeSec;
              audio.src = buildStreamUrl(currentId, activeHint, true);
              if (desiredRef.current.isPlaying) {
                void audio.play().catch((err: unknown) => {
                  const name = err instanceof Error ? err.name : '';
                  if (name === 'AbortError') return;
                  if (name === 'NotAllowedError') {
                    switchingSrcRef.current = false;
                    callbacksRef.current.onPlaybackStateChange(false, false);
                    updateMediaSessionPlaybackState('paused');
                  }
                });
              }
              return;
            }

            // Direct non-YouTube tracks or offline mode report playback error cleanly
            if (
              isDirectNonYouTubeTrack(currentId, activeHint) ||
              (typeof navigator !== 'undefined' && !navigator.onLine)
            ) {
              switchingSrcRef.current = false;
              intentionalAudioPauseRef.current = true;
              audio.pause();
              audio.removeAttribute('src');
              loadedAudioVideoIdRef.current = null;
              callbacksRef.current.onPlaybackError(422);
              return;
            }

            // Preserve current position and immediately hand off to iframe fallback
            switchingSrcRef.current = false;
            html5FailedUntilRef.current.set(currentId, Date.now() + 2 * 60 * 1000);
            intentionalAudioPauseRef.current = true;
            audio.pause();
            audio.removeAttribute('src');
            loadedAudioVideoIdRef.current = null;
            iframeStartSecondsRef.current = Math.max(0, resumeSec);
            initialAutoplayRef.current = desiredRef.current.isPlaying ? 1 : 0;
            playerReadyRef.current = false;
            playerStateRef.current = -1;
            engineModeRef.current = 'iframe';
            setEngineMode('iframe');
          }}
        />

        {showIframe && videoId && (
          <div
            role={showVideoFrame ? 'region' : undefined}
            aria-label={
              showVideoFrame
                ? trackTitle
                  ? `Video player for ${trackTitle}`
                  : 'Music video player'
                : undefined
            }
            className={
              showVideoFrame
                ? 'fixed bottom-24 right-4 sm:right-6 z-[60] w-[320px] sm:w-[380px] rounded-xl overflow-hidden bg-[#141418] border border-white/[0.12] shadow-2xl'
                : 'fixed bottom-0 right-0 w-[200px] h-[200px] opacity-[0.001] pointer-events-none z-0'
            }
            aria-hidden={!showVideoFrame}
          >
            {showVideoFrame && (
              <div className="flex items-center justify-between px-3 py-2 bg-[#18181F] border-b border-white/[0.08]">
                <span className="text-xs font-medium text-zinc-200 truncate pr-2">
                  {trackTitle || 'Music Video'}
                </span>
                <button
                  type="button"
                  onClick={onCloseVideoFrame}
                  aria-label="Minimize video"
                  className="p-1 text-zinc-400 hover:text-white rounded"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
            <div className="aspect-video w-full bg-black">
              <iframe
                key={`${videoId}-${iframeStartSecondsRef.current}`}
                ref={iframeRef}
                tabIndex={showVideoFrame ? undefined : -1}
                title={trackTitle ? `${trackTitle} audio player` : 'Meloori audio player'}
                src={embedSrc}
                onLoad={() => {
                  playerReadyRef.current = true;
                  registerListener();
                  sendCommand('setVolume', [desiredRef.current.volume]);
                  sendCommand(desiredRef.current.muted ? 'mute' : 'unMute');
                  if (desiredRef.current.isPlaying) {
                    sendCommand('playVideo');
                  }
                }}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        )}
      </>
    );
  })
);
