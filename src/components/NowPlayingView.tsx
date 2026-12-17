import { useEffect, useState } from 'react';
import { usePlaybackClock } from '../lib/playbackClock';
import {
  CheckCircle2,
  ChevronDown,
  FileText,
  ListMusic,
  MonitorPlay,
  Moon,
  Pause,
  Play,
  PlusCircle,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { LyricsResponse, TrackItem, ViewRoute } from '../types/music';
import { Artwork } from './Artwork';
import { DownloadTrackButton } from './DownloadTrackButton';

interface NowPlayingViewProps {
  open: boolean;
  track: TrackItem | null;
  isPlaying: boolean;
  isBuffering: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  isLiked: boolean;
  showVideo: boolean;
  sleepRemainingSec: number | null;
  sleepEndOfTrack: boolean;
  queue: TrackItem[];
  queueIndex: number;
  lyricsData: LyricsResponse | null;
  lyricsLoading: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: (track: TrackItem) => void;
  onToggleVideo: () => void;
  onSetSleepTimer: (minutes: number) => void;
  onToggleSleepEndOfTrack: () => void;
  onCancelSleepTimer: () => void;
  onPlayFromQueue: (index: number) => void;
  onRequestLyrics: () => void;
  onNavigate: (route: ViewRoute) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function NowPlayingView({
  open,
  track,
  isPlaying,
  isBuffering,
  volume,
  muted,
  shuffle,
  repeat,
  isLiked,
  showVideo,
  sleepRemainingSec,
  sleepEndOfTrack,
  queue,
  queueIndex,
  lyricsData,
  lyricsLoading,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onToggleVideo,
  onSetSleepTimer,
  onToggleSleepEndOfTrack,
  onCancelSleepTimer,
  onPlayFromQueue,
  onRequestLyrics,
  onNavigate,
}: NowPlayingViewProps) {
  const { currentTime, duration } = usePlaybackClock();
  const [subTab, setSubTab] = useState<'player' | 'lyrics' | 'queue' | 'sleep'>('player');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !track) return null;

  const effectiveDuration = duration > 0 ? duration : track.durationSeconds || 0;
  const progressPct = effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;
  const sleepActive = sleepRemainingSec !== null || sleepEndOfTrack;
  const formattedTotal = effectiveDuration > 0 ? formatTime(effectiveDuration) : track.duration || '0:00';
  const seekValueText = `${formatTime(currentTime)} of ${formattedTotal}`;

  const hiResThumb =
    track.thumbnail.includes('googleusercontent.com') || track.thumbnail.includes('ggpht.com')
      ? track.thumbnail.replace(/=w\d+-h\d+([^&]*)/, '=w800-h800$1')
      : track.thumbnail;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="now-playing-dialog-title"
      className="fixed inset-0 z-50 bg-gradient-to-b from-[#2B171D] via-[#121216] to-[#08080A] backdrop-blur-2xl flex flex-col overflow-hidden"
    >
      {/* Top Bar */}
      <div className="h-16 px-4 md:px-8 flex items-center justify-between border-b border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Minimize now playing"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-white text-xs font-medium transition-colors cursor-pointer"
        >
          <ChevronDown className="w-4 h-4" aria-hidden="true" />
          <span>Minimize</span>
        </button>

        <div className="text-center min-w-0 px-3">
          <div className="text-[11px] uppercase tracking-wider text-zinc-300 font-semibold">
            Playing from Meloori
          </div>
          {track.album?.name && (
            <div className="text-xs text-zinc-200 truncate max-w-[200px] sm:max-w-[320px]">
              {track.album.name}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 min-w-[44px]">
          {!track.audioUrl && (
            <button
              type="button"
              aria-pressed={showVideo}
              aria-label="Toggle music video"
              onClick={onToggleVideo}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                showVideo
                  ? 'bg-[#1ED760] text-black font-semibold'
                  : 'bg-white/[0.07] hover:bg-white/[0.14] text-zinc-200'
              }`}
            >
              <MonitorPlay className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Video</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-6 md:px-10">
        <div className="max-w-xl mx-auto flex flex-col items-center space-y-6">
          {/* Sub-view switcher */}
          <div
            role="tablist"
            aria-label="Now playing views"
            className="flex items-center gap-1.5 bg-black/35 border border-white/[0.09] rounded-xl p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'player'}
              onClick={() => setSubTab('player')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'player' ? 'bg-white text-black font-semibold' : 'text-zinc-300 hover:text-white'
              }`}
            >
              Artwork
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'lyrics'}
              onClick={() => {
                setSubTab('lyrics');
                onRequestLyrics();
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'lyrics' ? 'bg-white text-black font-semibold' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lyrics</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'queue'}
              onClick={() => setSubTab('queue')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'queue' ? 'bg-white text-black font-semibold' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Queue ({queue.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'sleep'}
              onClick={() => setSubTab('sleep')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'sleep'
                  ? 'bg-white text-black font-semibold'
                  : sleepActive
                    ? 'text-[#1ED760]'
                    : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {sleepRemainingSec !== null ? formatTime(sleepRemainingSec) : 'Timer'}
              </span>
            </button>
          </div>

          {subTab === 'player' && (
            <div
              role="tabpanel"
              aria-label="Album artwork"
              className="w-full max-w-[360px] aspect-square rounded-2xl overflow-hidden shadow-2xl border border-white/[0.12] bg-[#141418]"
            >
              <Artwork
                src={hiResThumb}
                alt={`${track.title} album cover`}
                className="w-full h-full"
                rounded="lg"
                width={360}
                height={360}
                sizes="(max-width: 640px) 90vw, 360px"
                priority
              />
            </div>
          )}

          {subTab === 'lyrics' && (
            <div
              role="tabpanel"
              aria-label="Track lyrics"
              className="w-full rounded-2xl bg-[#141418]/90 border border-white/[0.08] p-5 min-h-[300px] max-h-[360px] overflow-y-auto"
            >
              {lyricsLoading ? (
                <div className="py-16 text-center text-sm text-zinc-400">Loading lyrics...</div>
              ) : lyricsData?.lyrics ? (
                <div className="space-y-4">
                  <pre className="whitespace-pre-wrap font-sans text-sm text-zinc-200 leading-relaxed">
                    {lyricsData.lyrics}
                  </pre>
                  {lyricsData.source && (
                    <div className="text-xs text-zinc-400 pt-2 border-t border-white/[0.06]">
                      {lyricsData.source}
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-16 text-center text-sm text-zinc-400">
                  Lyrics are not available for this track.
                </div>
              )}
            </div>
          )}

          {subTab === 'queue' && (
            <div
              role="tabpanel"
              aria-label="Playback queue"
              className="w-full rounded-2xl bg-[#141418]/90 border border-white/[0.08] p-3 min-h-[300px] max-h-[360px] overflow-y-auto space-y-1"
            >
              {queue.map((item, idx) => {
                const isCurrent = idx === queueIndex;
                return (
                  <button
                    key={`${item.id}-${idx}`}
                    type="button"
                    onClick={() => onPlayFromQueue(idx)}
                    className={`w-full flex items-center gap-3 p-2 rounded-lg text-left transition-colors cursor-pointer ${
                      isCurrent ? 'bg-white/[0.1]' : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    <Artwork
                      src={item.thumbnail}
                      alt={`${item.title} cover art`}
                      className="w-10 h-10 shrink-0"
                      rounded="md"
                      width={40}
                      height={40}
                      sizes="40px"
                    />
                    <div className="min-w-0 flex-1">
                      <div className={`text-sm font-medium truncate ${isCurrent ? 'text-[#1ED760]' : 'text-white'}`}>
                        {item.title}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        {item.artists.map((a) => a.name).join(', ')}
                      </div>
                    </div>
                    <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">
                      {item.duration || ''}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {subTab === 'sleep' && (
            <div
              role="tabpanel"
              aria-label="Sleep timer"
              className="w-full rounded-2xl bg-[#141418]/90 border border-white/[0.08] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">Sleep Timer</h2>
                  <p className="text-xs text-zinc-400">
                    Automatically pauses playback when the timer finishes.
                  </p>
                </div>
                {sleepActive && (
                  <button
                    type="button"
                    onClick={onCancelSleepTimer}
                    className="text-xs font-semibold text-[#1ED760] hover:underline cursor-pointer"
                  >
                    Turn off
                  </button>
                )}
              </div>

              {sleepRemainingSec !== null && (
                <div className="rounded-xl bg-[#0E0E12] border border-white/[0.08] px-4 py-3 flex items-center justify-between">
                  <span className="text-xs text-zinc-400">Stopping playback in</span>
                  <span className="font-mono text-lg font-semibold text-white tabular-nums">
                    {formatTime(sleepRemainingSec)}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[15, 30, 45, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => onSetSleepTimer(mins)}
                    className="px-3 py-2.5 rounded-xl bg-[#1C1C22] hover:bg-white/[0.1] border border-white/[0.06] text-xs font-mono font-medium text-white tabular-nums cursor-pointer"
                  >
                    {mins} min
                  </button>
                ))}
              </div>

              <button
                type="button"
                aria-pressed={sleepEndOfTrack}
                onClick={onToggleSleepEndOfTrack}
                className={`w-full px-4 py-2.5 rounded-xl text-xs font-medium text-left transition-colors cursor-pointer ${
                  sleepEndOfTrack
                    ? 'bg-[#1ED760]/15 text-[#1ED760] border border-[#1ED760]/40'
                    : 'bg-[#1C1C22] hover:bg-white/[0.1] border border-white/[0.06] text-zinc-200'
                }`}
              >
                Stop after current track finishes
              </button>
            </div>
          )}

          {/* Full Track Metadata + Green Like/Check + Queue Button */}
          <div className="w-full flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2
                id="now-playing-dialog-title"
                className="font-display text-xl sm:text-2xl font-bold text-white leading-snug"
              >
                {track.title}
              </h2>
              <div className="mt-1 text-sm text-zinc-300 flex flex-wrap items-center gap-x-1">
                {track.artists.map((a, idx) => (
                  <span key={`${a.name}-${idx}`} className="inline-flex items-center">
                    {idx > 0 && <span className="mr-1">,</span>}
                    {a.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate({ view: 'artist', id: a.id! });
                        }}
                        className="hover:text-white hover:underline cursor-pointer"
                      >
                        {a.name}
                      </button>
                    ) : (
                      <span>{a.name}</span>
                    )}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <DownloadTrackButton track={track} variant="icon" />
              <button
                type="button"
                onClick={() => setSubTab((t) => (t === 'queue' ? 'player' : 'queue'))}
                aria-label="View queue"
                className={`p-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] transition-colors cursor-pointer ${
                  subTab === 'queue' ? 'text-[#1ED760]' : 'text-zinc-300'
                }`}
              >
                <ListMusic className="w-5 h-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onToggleLike(track)}
                aria-pressed={isLiked}
                aria-label={isLiked ? `Remove ${track.title} from Liked Songs` : `Add ${track.title} to Liked Songs`}
                className={`p-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] transition-colors cursor-pointer ${
                  isLiked ? 'text-[#1ED760]' : 'text-zinc-300'
                }`}
              >
                {isLiked ? (
                  <CheckCircle2 className="w-6 h-6 fill-[#1ED760] text-black" aria-hidden="true" />
                ) : (
                  <PlusCircle className="w-6 h-6" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Full Seek Scrubber */}
          <div className="w-full space-y-2">
            <div className="relative w-full h-5 flex items-center">
              <div className="w-full h-1.5 rounded-full bg-white/[0.16] overflow-hidden" aria-hidden="true">
                <div
                  className="h-full bg-white transition-[width] duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={effectiveDuration || 100}
                step={1}
                value={Math.min(currentTime, effectiveDuration || 100)}
                disabled={effectiveDuration === 0}
                onChange={(e) => onSeek(Number(e.target.value))}
                aria-label="Seek track position"
                aria-valuetext={seekValueText}
                className="studio-range absolute inset-0 w-full h-full opacity-0 hover:opacity-100 focus:opacity-100"
              />
            </div>

            <div className="flex items-center justify-between font-mono text-xs tabular-nums text-zinc-300">
              <span>{formatTime(currentTime)}</span>
              <span>{formattedTotal}</span>
            </div>
          </div>

          {/* Primary Transport Controls */}
          <div className="w-full flex items-center justify-between max-w-sm">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-pressed={shuffle}
              aria-label="Toggle shuffle"
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                shuffle ? 'text-[#1ED760]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Shuffle className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous track"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-zinc-100 hover:text-white transition-colors cursor-pointer"
            >
              <SkipBack className="w-7 h-7 fill-current" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-busy={isBuffering}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-16 h-16 rounded-full bg-white text-black hover:scale-105 active:scale-95 transition-transform flex items-center justify-center shadow-xl cursor-pointer"
            >
              {isBuffering ? (
                <span
                  aria-hidden="true"
                  className="w-6 h-6 border-2 border-black/30 border-t-black rounded-full animate-spin"
                />
              ) : isPlaying ? (
                <Pause className="w-7 h-7 fill-black" aria-hidden="true" />
              ) : (
                <Play className="w-7 h-7 fill-black ml-0.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Next track"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-zinc-100 hover:text-white transition-colors cursor-pointer"
            >
              <SkipForward className="w-7 h-7 fill-current" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label={`Repeat mode: ${repeat}`}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                repeat !== 'off' ? 'text-[#1ED760]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              {repeat === 'one' ? (
                <Repeat1 className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Repeat className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Volume + Device Row */}
          <div className="w-full max-w-sm flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={muted}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="p-1.5 text-zinc-300 hover:text-white cursor-pointer"
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <div className="relative flex-1 h-4 flex items-center">
              <div className="w-full h-1 rounded-full bg-white/[0.16] overflow-hidden" aria-hidden="true">
                <div className="h-full bg-[#1ED760]" style={{ width: `${muted ? 0 : volume}%` }} />
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={muted ? 0 : volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                aria-valuetext={`${muted ? 0 : volume} percent`}
                className="studio-range absolute inset-0 w-full h-full opacity-0 hover:opacity-100 focus:opacity-100"
              />
            </div>
            <span className="font-mono text-xs tabular-nums text-zinc-300 w-9 text-right">
              {muted ? 0 : volume}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
